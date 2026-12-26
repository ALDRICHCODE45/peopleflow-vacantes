"""Builds the three artboards of the board card. The same candidates and states in each one: python3 design/board-card/_src/build.py"""
import json, pathlib

OUT = pathlib.Path(__file__).resolve().parent.parent
ICON = {
    "dots": '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    "clock": '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    "check": '<path d="M20 6 9 17l-5-5"/>',
    "x": '<path d="M18 6 6 18M6 6l12 12"/>',
    "eye": '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    "send": '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    "chat": '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/>',
    "undo": '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    "arrow": '<path d="M5 12h14M12 5l7 7-7 7"/>',
    "brain": '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    "lock": '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    "user": '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
}
def icon(name, size=14):
    return f'<svg aria-hidden="true" width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">{ICON[name]}</svg>'

# kind: whose turn it is. you = the recruiter must act; wait = somebody else; done = nothing to do; none = nothing sent.
P = lambda name, title, days, fit=None, kind="none", tone="", ico="", text="", detail="", action="", manual=False, tag="", late=False: dict(locals())
BOARD = [
    ("Nuevos", "new", True, [
        P("Mariana Torres Vega", "Coordinadora de Compras", "Hoy", (3, 0, 1)),
        P("Luis Alberto Cárdenas Mondragón", "Ingeniero en Desarrollo de Software", "2 días", (2, 1, 1), manual=True),
    ]),
    ("Screening", "info", False, [
        P("Jorge Luis Castañeda Ruiz", "Jefe de Almacén", "3 días", (3, 0, 1), "you", "brand", "chat", "Rogelio preguntó", "Hace 2 horas", "Responder"),
        P("Ana Sofía Beltrán", "Analista Sr. de Logística", "1 día", (4, 0, 0), "wait", "info", "eye", "Rogelio lo abrió ayer", "Responde antes del lunes"),
        P("Karla Quintanilla", "Coordinadora de Compras", "12 días", (2, 0, 2), late=True),
    ]),
    ("Screening OK", "review", False, [
        P("Roberto Hernández Flores", "Ingeniero en Desarrollo de Software", "Hoy", (3, 0, 1), "done", "yes", "check", "Le interesa a Rogelio", "Avanzó solo", "Deshacer", manual=True),
        P("Paola Garza Treviño", "Gerente de Operaciones", "1 día", (4, 0, 0), "you", "yes", "check", "Le interesa a Rogelio", "Te toca moverlo", "Mover"),
    ]),
    ("En proceso", "process", False, [
        P("Raúl Ibarra Montes", "Auxiliar de Almacén", "4 días", (3, 1, 0), "wait", "info", "brain", "Psicometría enviada", "Vence el jueves", tag="Entrevista con el cliente"),
    ]),
    ("Descartados", "danger", True, [
        P("Iván Salgado Peña", "Supervisor de Patio", "5 días", None, "done", "no", "x", "Rogelio prefiere no avanzar", "Sueldo fuera de rango"),
    ]),
]
initials = lambda name: "".join(part[0] for part in name.split()[:2])

def bar(fit, words=True):
    if not fit: return ""
    yes, no, open_ = fit
    cells = '<i class="ok"></i>' * yes + '<i class="ko"></i>' * no + "<i></i>" * open_
    total = sum(fit)
    label = f"Cumple {yes} de {total}"
    return f'<div class="fit" title="{label}"><span class="bar" role="img" aria-label="{label}">{cells}</span>{f"<span>{yes} de {total}</span>" if words else ""}</div>'

menu = lambda name: f'<button type="button" class="menu" aria-label="Acciones de {name}">{icon("dots", 16)}</button>'
who = lambda p: f'<span class="av" aria-hidden="true">{initials(p["name"])}</span>'

def signal(p):
    """01: the card, and under it one strip that says where the ball is."""
    strip = ""
    if p["text"]:
        button = f'<button type="button" class="act{" main" if p["kind"] == "you" else ""}">{p["action"]}</button>' if p["action"] else ""
        strip = f'<div class="strip {p["tone"]}">{icon(p["ico"])}<p><b>{p["text"]}</b><span>{p["detail"]}</span></p>{button}</div>'
    tag = f'<span class="tag">{p["tag"]}</span>' if p["tag"] else ""
    return f'''<article class="card">
<div class="top">{who(p)}<div class="id"><button type="button" class="name">{p["name"]}</button><p>{p["title"]}</p></div>{menu(p["name"])}</div>
{tag}<div class="facts">{bar(p["fit"])}<span class="time{" late" if p["late"] else ""}">{icon("clock", 13)}{p["days"]}{" aquí" if p["days"] != "Hoy" else ""}</span></div>
{strip}</article>'''

def turn(p):
    """02: what needs you is big; what waits for somebody else is one quiet line."""
    if p["kind"] == "you" or p["late"]:
        reason = p["text"] or "Lleva 12 días sin moverse"
        action = p["action"] or "Revisar"
        return f'''<article class="card big"><p class="label">{icon(p["ico"] or "clock", 13)}{reason}</p>
<div class="top">{who(p)}<div class="id"><button type="button" class="name">{p["name"]}</button><p>{p["title"]}</p></div>{menu(p["name"])}</div>
{bar(p["fit"])}<div class="row"><span class="time">{p["detail"] or "Desde el 14 de diciembre"}</span><button type="button" class="act main">{action}</button></div></article>'''
    line = p["text"] or ("Llegó hoy" if p["days"] == "Hoy" else f'{p["days"]} aquí')
    ico = icon(p["ico"] or "clock", 13)
    undo = f'<button type="button" class="act">{icon("undo", 13)}Deshacer</button>' if p["action"] == "Deshacer" else ""
    return f'''<article class="card small"><div class="top">{who(p)}<div class="id"><button type="button" class="name">{p["name"]}</button><p class="line {p["tone"]}">{ico}{line}</p></div>{menu(p["name"])}</div>{undo}</article>'''

def compact(p):
    """03: two lines each; the state is a mark on the avatar and the words are the one fact that matters."""
    mark = f'<span class="mark {p["tone"]}">{icon(p["ico"], 10)}</span>' if p["ico"] else ""
    line = p["text"] or p["title"]
    right = f'<span class="time{" late" if p["late"] else ""}">{p["days"]}</span>'
    yours = " yours" if p["kind"] == "you" else ""
    return f'''<article class="card{yours}"><span class="face">{who(p)}{mark}</span><div class="id"><button type="button" class="name">{p["name"]}</button><p class="line {p["tone"] if p["kind"] == "you" else ""}">{line}</p>{bar(p["fit"], False)}</div><div class="side">{right}{menu(p["name"])}</div></article>'''

BASE = '''
:root{--bg:#F7F5FB;--fg:#1A1626;--card:#FFF;--muted:#F1EEF7;--mfg:#6B6480;--border:#E4DFF0;--primary:#9336EA;--ptext:#7B22C9;--info:oklch(.45 .16 250);--review:oklch(.47 .12 70);--success:oklch(.46 .13 152);--danger:oklch(.45 .2 25);color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#F7F5FB}}
*{box-sizing:border-box;margin:0}body{background:var(--bg);color:var(--fg);font:14px/1.4 Geist,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;padding:28px 32px 36px}
button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-align:left}button:focus-visible{outline:2px solid var(--ptext);outline-offset:2px;border-radius:6px}
header h1{font-size:22px;font-weight:600;letter-spacing:-.02em}header p{color:var(--mfg);margin-top:4px;max-width:92ch;text-wrap:pretty}
.board{display:grid;grid-template-columns:repeat(5,284px);gap:12px;margin-top:22px;align-items:start}
.col{--s:var(--mfg);border-radius:12px;padding:8px;background:color-mix(in oklch,var(--s) 4%,var(--bg));min-height:var(--col,520px)}.col.info{--s:var(--info)}.col.review{--s:var(--review)}.col.process{--s:var(--primary)}.col.danger{--s:var(--danger)}
.col h2{display:flex;align-items:center;gap:8px;height:40px;padding:0 10px;margin-bottom:10px;border-radius:8px;font-size:13px;font-weight:600;color:var(--s);background:color-mix(in oklch,var(--s) 10%,var(--card))}.col h2:before{content:"";width:8px;height:8px;border-radius:99px;background:currentColor}.col h2 em{font-style:normal;font-weight:500;background:var(--card);border-radius:99px;padding:1px 8px;font-size:12px}.col h2 svg{margin-left:auto}.col h2 .mine{margin-left:auto;color:var(--ptext);font-weight:600;font-size:12px}
.cards{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
.card{background:var(--card);border-radius:12px;box-shadow:0 0 0 1px color-mix(in srgb,var(--fg) 6%,transparent),0 1px 2px color-mix(in srgb,var(--fg) 6%,transparent);transition:box-shadow .16s,translate .16s}.card:hover{box-shadow:0 0 0 1px color-mix(in srgb,var(--primary) 30%,transparent),0 6px 16px -6px color-mix(in srgb,var(--fg) 18%,transparent)}@media (prefers-reduced-motion:reduce){.card{transition:none}}
.av{display:grid;place-items:center;flex:none;width:32px;height:32px;border-radius:99px;background:var(--muted);color:var(--mfg);font-size:12px;font-weight:500}
.top{display:flex;gap:10px;align-items:flex-start}.id{flex:1;min-width:0}.name{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-weight:600;line-height:1.3}.name:hover{color:var(--ptext)}.id p{color:var(--mfg);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
.menu{display:grid;place-items:center;width:32px;height:32px;margin:-4px -6px 0 0;border-radius:8px;color:var(--mfg)}.menu:hover{background:var(--muted);color:var(--fg)}
.fit{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--mfg);font-variant-numeric:tabular-nums}.bar{display:flex;gap:2px}.bar i{width:14px;height:5px;border-radius:9px;background:var(--border)}.bar .ok{background:var(--success)}.bar .ko{background:var(--danger)}
.time{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--mfg);white-space:nowrap}.time.late{color:var(--review);font-weight:600}
.act{display:inline-flex;align-items:center;gap:5px;height:32px;padding:0 10px;border-radius:8px;font-size:12.5px;font-weight:600;white-space:nowrap}.act:hover{background:color-mix(in srgb,var(--fg) 6%,transparent)}.act.main{background:var(--primary);color:#fff}.act.main:hover{background:var(--ptext)}
@media (pointer:coarse){.act,.menu{min-height:44px;min-width:44px}}
.why{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-top:26px;padding-top:20px;border-top:1px solid var(--border);max-width:1468px}.why b{display:block;margin-bottom:3px}.why p{color:var(--mfg);text-wrap:pretty}
'''
S1 = '''
.card{overflow:hidden}.card .top{padding:12px 12px 0}.facts{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px 12px}.facts .time:only-child{margin-left:0}.tag{display:inline-block;margin:8px 12px 0;padding:2px 8px;border-radius:99px;background:var(--muted);font-size:12px;font-weight:500}
.strip{display:flex;align-items:center;gap:8px;min-height:44px;padding:6px 8px 6px 12px;background:color-mix(in oklab,var(--t,var(--mfg)) 7%,var(--card));color:var(--t,var(--mfg))}.strip>svg{flex:none}.strip p{flex:1;min-width:0;font-size:12.5px;line-height:1.3}.strip b{display:block;font-weight:600}.strip p span{color:var(--mfg);font-size:12px}
.strip.yes{--t:var(--success)}.strip.brand{--t:var(--ptext)}.strip.info{--t:var(--info)}.strip.no{--t:var(--mfg)}.strip .act{color:var(--fg);background:var(--card);box-shadow:0 0 0 1px color-mix(in srgb,var(--fg) 10%,transparent)}.strip .act.main{background:var(--primary);box-shadow:none}.strip .act.main{color:#fff}
'''
S2 = '''
.big{padding:12px;box-shadow:0 0 0 1.5px color-mix(in srgb,var(--primary) 45%,transparent),0 6px 18px -8px color-mix(in srgb,var(--primary) 40%,transparent);display:grid;gap:10px}.label{display:flex;align-items:center;gap:6px;color:var(--ptext);font-size:12.5px;font-weight:600}.row{display:flex;align-items:center;justify-content:space-between}
.small{padding:10px 12px;background:color-mix(in oklab,var(--card) 70%,var(--bg))}.small .name{font-weight:500;-webkit-line-clamp:1}.small .line{display:flex;align-items:center;gap:5px;overflow:visible}.small .line.yes{color:var(--success)}.small .act{margin:6px 0 -2px 36px;height:28px;color:var(--mfg)}
'''
S3 = '''
.card{display:flex;gap:10px;padding:9px 6px 9px 10px;align-items:flex-start}.face{position:relative}.mark{position:absolute;right:-4px;bottom:-3px;display:grid;place-items:center;width:17px;height:17px;border-radius:99px;border:2px solid var(--card);background:var(--mfg);color:#fff}.mark.yes{background:var(--success)}.mark.brand{background:var(--primary)}.mark.info{background:var(--info)}
.name{-webkit-line-clamp:1;font-size:13.5px}.line.brand{color:var(--ptext);font-weight:600}.line.yes{color:var(--success);font-weight:600}.id .fit{margin-top:6px}.bar i{height:3px}.side{display:grid;justify-items:end}.side .time{padding:2px 6px 0 0}.side .menu{margin:0;height:28px}.yours{box-shadow:inset 3px 0 0 var(--primary),0 0 0 1px color-mix(in srgb,var(--fg) 6%,transparent)}
'''
DIRECTIONS = [
    ("01-una-sola-senal.html", "01 · Una sola señal (recomendada)", "Tranquila y clara: el candidato arriba y una franja que dice qué pasa. La tarjeta crece solo cuando hay algo que decir", signal, S1, 640,
     "El candidato arriba. Abajo, una sola franja que dice qué pasa y qué puedes hacer.",
     [("La franja", "Aparece solo si hay algo que decir. «Deshacer» vive ahí, chico, al lado de lo que deshace. Morado lleno solo cuando te toca a ti."), ("Lo que se fue", "El nombre del archivo del CV, la fecha repetida y «Avanzó a Screening OK», que ya lo dice la columna. Todo sigue en la ficha."), ("El tiempo", "«3 días aquí» en vez de una fecha que hay que calcular. Se pone ámbar cuando alguien lleva mucho sin moverse.")]),
    ("02-te-toca-a-ti.html", "02 · Te toca a ti", "Dice al instante dónde actuar; pero las tarjetas cambian de tamaño y el puesto se pierde en las que esperan", turn, S2, 640,
     "Lo que necesita algo de ti se ve grande. Lo que espera a otra persona se encoge.",
     [("Dos tamaños", "Entras al tablero y ves a quién atender sin leer todo. La columna también lo cuenta."), ("Un botón por tarjeta", "Responder, mover o revisar: la acción que toca, nada más."), ("Lo que cuesta", "Las tarjetas saltan de tamaño al cambiar de estado, y en las chicas no se ve el puesto ni el checklist.")]),
    ("03-compacta.html", "03 · Compacta", "Caben casi el doble de candidatos; menos texto y las acciones quedan en el menú", compact, S3, 480,
     "Dos líneas por candidato. El estado es una marca sobre sus iniciales.",
     [("Más candidatos a la vista", "Pensada para vacantes con decenas de personas por columna."), ("Un solo dato", "Si pasa algo con el cliente, reemplaza al puesto. Lo que te toca lleva una línea morada."), ("Lo que cuesta", "«Deshacer» y «Responder» quedan en el menú o en la ficha: un toque más. Los nombres largos se cortan.")]),
]
for file, title, tradeoff, draw, css, height, lead, why in DIRECTIONS:
    columns = ""
    for name, tone, locked, people in BOARD:
        mine = sum(1 for p in people if p["kind"] == "you" or p["late"])
        extra = f'<span class="mine">{mine} te toca{"n" if mine > 1 else ""}</span>' if draw is turn and mine else icon("lock", 14) if locked else ""
        columns += f'<section class="col {tone}" aria-label="{name}"><h2>{name}<em>{len(people)}</em>{extra}</h2><div class="cards">{"".join(map(draw, people))}</div></section>'
    notes = "".join(f"<div><b>{head}</b><p>{text}</p></div>" for head, text in why)
    (OUT / file).write_text(f'<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>{title}</title><style>{BASE}{css}.col{{--col:{height}px}}</style></head><body><header><h1>{title.split(" · ")[1]}</h1><p>{lead}</p></header><main class="board">{columns}</main><section class="why" aria-label="Por qué">{notes}</section></body></html>')
(OUT / "design.json").write_text(json.dumps({
    "title": "Tarjeta del candidato en el tablero", "brief": "La tarjeta que se arrastra mezcla todo al mismo nivel (comentario del usuario en staging, 2026-12-26). Tres formas de ordenarla con los mismos candidatos y estados; se conserva la barra del checklist que ya aprobó.",
    "feature": "odd/tasks/client-approval.md",
    "artboards": [{"file": file, "title": title, "tradeoff": tradeoff, "width": 1532, "height": 930 if height > 500 else 780} for file, title, tradeoff, *_, in DIRECTIONS for height in [_[2]]],
}, ensure_ascii=False, indent=2) + "\n")
