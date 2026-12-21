/* Shared runtime for the board-signature artboards: reduced-motion state (the OS setting, or the artboard's
   «Movimiento» switch that simulates it), theme of a host, band alignment and instance registry. */
window.PFX = (function () {
  var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  var forced = null;
  var subs = [];
  var api = {
    instances: [],
    reduced: function () { return forced === null ? mq.matches : forced; },
    force: function (value) { forced = value; subs.forEach(function (f) { f(); }); },
    onMotion: function (f) { subs.push(f); },
    themeOf: function (el) {
      var t = el.closest('[data-theme]');
      return t && t.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    },
    /* Places an effect host (absolute child of the page mock) so its vertical centre sits on `target`'s centre,
       from `top` (px from the page mock's top). Artboard layout helper; in product this is CSS. */
    centreOn: function (host, target, top) {
      var page = host.offsetParent;
      if (!page || !target) return;
      var pr = page.getBoundingClientRect();
      var tr = target.getBoundingClientRect();
      var centre = tr.top + tr.height / 2 - pr.top;
      host.style.top = top + 'px';
      host.style.height = Math.max(0, 2 * (centre - top)) + 'px';
    },
    /* Mounts `factory(host)` on every `selector`, re-mounting when the motion preference flips. */
    mountAll: function (selector, factory) {
      document.querySelectorAll(selector).forEach(function (host) {
        var inst = null;
        var start = function () {
          if (inst) inst.destroy();
          inst = factory(host);
          inst.host = host;
          var i = api.instances.indexOf(entry);
          if (i < 0) api.instances.push(entry);
        };
        var entry = { host: host, get: function () { return inst; } };
        start();
        api.onMotion(start);
      });
    }
  };
  if (mq.addEventListener) mq.addEventListener('change', function () { subs.forEach(function (f) { f(); }); });
  return api;
})();

/* Artboard «Movimiento» switch: Animado / Reducido (simulates prefers-reduced-motion: reduce). */
document.querySelectorAll('[data-motion-switch]').forEach(function (group) {
  var buttons = group.querySelectorAll('button');
  var sync = function () {
    var reduced = PFX.reduced();
    buttons.forEach(function (b) { b.setAttribute('aria-pressed', String((b.value === 'reduce') === reduced)); });
  };
  buttons.forEach(function (b) {
    b.addEventListener('click', function () { PFX.force(b.value === 'reduce'); });
  });
  PFX.onMotion(sync);
  sync();
});
