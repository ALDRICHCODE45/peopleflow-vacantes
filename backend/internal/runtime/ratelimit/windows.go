package ratelimit

import (
	"container/list"
	"net/http"
	"net/netip"
	"sync"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/requestmeta"
)

// Windows is one table of fixed-window counters with bounded memory and O(1)
// amortized work per request under its mutex (no full sweep):
//   - fresh holds keys with one request in their window, ordered by window
//     start (= expiry order): expired ones are popped from the front, and the
//     oldest is evicted when the table is full — losing at most one request of
//     budget, never a client that spent more;
//   - held holds keys with two or more requests, in promotion order; they are
//     evicted (oldest first) only when no fresh key is left.
type Windows struct {
	mu          sync.Mutex
	limit       int
	window      time.Duration
	maxKeys     int
	now         func() time.Time
	keys        map[string]*list.Element
	fresh, held *list.List
}

type entry struct {
	key     string
	count   int
	expires time.Time
	held    bool
}

// NewWindows builds one table; now is the clock.
func NewWindows(limit int, window time.Duration, maxKeys int, now func() time.Time) *Windows {
	return &Windows{limit: limit, window: window, maxKeys: maxKeys, now: now,
		keys: map[string]*list.Element{}, fresh: list.New(), held: list.New()}
}

// Admit counts one request against key; a positive wait means it is over the limit.
func (w *Windows) Admit(key string) time.Duration {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.limit <= 0 || w.window <= 0 || w.maxKeys <= 0 {
		return time.Second // misconfigured: refuse rather than serve unlimited
	}
	now := w.now()
	w.reclaim(now)
	if el, ok := w.keys[key]; ok {
		e := el.Value.(*entry)
		if now.Before(e.expires) {
			if e.count >= w.limit {
				return e.expires.Sub(now)
			}
			e.count++
			if !e.held {
				// Second request: protect it from flood eviction.
				w.fresh.Remove(el)
				e.held = true
				w.keys[key] = w.held.PushBack(e)
			}
			return 0
		}
		// Expired: a new window, back to fresh.
		w.remove(el)
	}
	if len(w.keys) >= w.maxKeys {
		w.evict()
	}
	e := &entry{key: key, count: 1, expires: now.Add(w.window)}
	w.keys[key] = w.fresh.PushBack(e)
	return 0
}

// Wait tells how long a key must wait without counting anything; zero when it still has budget.
func (w *Windows) Wait(key string) time.Duration {
	w.mu.Lock()
	defer w.mu.Unlock()
	now := w.now()
	if el, ok := w.keys[key]; ok {
		if e := el.Value.(*entry); now.Before(e.expires) && e.count >= w.limit {
			return e.expires.Sub(now)
		}
	}
	return 0
}

// reclaim pops expired entries from both fronts (amortized O(1): each entry
// is popped once). held is in promotion order, so an expired entry behind a
// live one waits for a later call or for eviction; it never blocks anyone.
func (w *Windows) reclaim(now time.Time) {
	for _, l := range []*list.List{w.fresh, w.held} {
		for el := l.Front(); el != nil && !now.Before(el.Value.(*entry).expires); el = l.Front() {
			w.remove(el)
		}
	}
}

func (w *Windows) evict() {
	if el := w.fresh.Front(); el != nil {
		w.remove(el)
		return
	}
	if el := w.held.Front(); el != nil {
		w.remove(el)
	}
}

func (w *Windows) remove(el *list.Element) {
	e := el.Value.(*entry)
	if e.held {
		w.held.Remove(el)
	} else {
		w.fresh.Remove(el)
	}
	delete(w.keys, e.key)
}

// Len is how many keys the table holds.
func (w *Windows) Len() int {
	w.mu.Lock()
	defer w.mu.Unlock()
	return len(w.keys)
}

// ClientKey is the client address requestmeta resolved before every route: the BFF-attested one when the proxy secret
// matches, else the TCP peer or, only behind trusted proxies, the forwarded client; IPv6 shares its /64. It never uses caller text: a missing or unparseable client shares
// one "unknown" bucket.
func ClientKey(r *http.Request) string {
	meta, ok := requestmeta.FromContext(r.Context())
	if !ok || meta.IP == nil || !meta.IP.IsValid() {
		return "unknown"
	}
	ip := meta.IP.Unmap()
	if ip.Is6() {
		return netip.PrefixFrom(ip, 64).Masked().String()
	}
	return ip.String()
}
