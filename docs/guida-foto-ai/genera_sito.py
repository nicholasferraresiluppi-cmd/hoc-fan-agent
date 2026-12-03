"""Guida foto per il sosia AI — versione SITO (una pagina, scelta lingua IT/EN/ES).

Uso: python3 genera_sito.py
Scrive sito/index.html + sito/img/, da copiare in
~/Documents/progetti/hoc-offerte/public/guida-foto/ e pubblicare su Vercel
(https://welcome.houseofcreators.app/guida-foto).
Lingua: ?l=es|en|it nel link, altrimenti quella del telefono, altrimenti inglese.
Testi: dizionario T in genera.py (una sola fonte per PNG e sito).
"""
import html as _h
import pathlib
import shutil

from genera import FISICO, T, VOLTO

QUI = pathlib.Path(__file__).resolve().parent
OUT = QUI / "sito"
LINGUE = ["es", "en", "it"]
NOMI = {"es": "Español", "en": "English", "it": "Italiano"}
TITOLI = {l: T[l]["titolo"] for l in LINGUE}


def tr(chiave_fn, tag="span"):
    """Un elemento per lingua; il CSS mostra solo quella scelta."""
    return "".join(f'<{tag} class="t {l}">{chiave_fn(T[l])}</{tag}>' for l in LINGUE)


def card(img, i, n):
    def tit(t, i=i):
        lst = t["volto"] if img in VOLTO else t["fisico"]
        return _h.escape(lst[i][0])

    def det(t, i=i):
        lst = t["volto"] if img in VOLTO else t["fisico"]
        testo, _, num = lst[i][1].rpartition(" · ")
        return f'{_h.escape(testo)}<em>{_h.escape(num)}</em>'

    return (f'<figure><img src="img/{img}.jpg" alt="" loading="lazy">'
            f'<figcaption><b>{n} · {tr(tit)}</b><small>{tr(det)}</small></figcaption></figure>')


def pagina():
    volto = "".join(card(img, i, i + 1) for i, img in enumerate(VOLTO))
    fisico = "".join(card(img, i, len(VOLTO) + i + 1) for i, img in enumerate(FISICO))
    regole = tr(lambda t: "<ul>" + "".join(f"<li>{r}</li>" for r in t["regole"]) + "</ul>", "div")
    bottoni = "".join(f'<button data-l="{l}">{NOMI[l]}</button>' for l in LINGUE)
    nascondi = " ".join(f'html.l-{l} .t:not(.{l}){{display:none}}' for l in LINGUE)
    return f"""<!DOCTYPE html>
<html lang="en" class="l-en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<base href="/guida-foto/">
<title>{TITOLI['en']}</title>
<style>
*{{box-sizing:border-box;margin:0;padding:0}}
body{{font-family:-apple-system,"Helvetica Neue",Arial,sans-serif;color:#1a1a1a;background:#faf9f7;line-height:1.4}}
main{{max-width:980px;margin:0 auto;padding:20px 18px 48px}}
header{{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}}
.brand{{font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#888}}
.lang{{display:flex;border:1px solid #ddd;border-radius:999px;padding:3px;gap:2px;background:#fff}}
.lang button{{font:600 13px inherit;font-family:inherit;background:transparent;color:#777;border:0;padding:7px 12px;border-radius:999px;cursor:pointer}}
.lang button[aria-pressed="true"]{{background:#1a1a1a;color:#fff}}
h1{{font-size:clamp(28px,6vw,42px);letter-spacing:-.02em;margin-top:22px}}
.sub{{font-size:17px;color:#555;margin-top:8px}}
.tot{{margin-top:18px;background:#1a1a1a;color:#fff;border-radius:16px;padding:18px 20px;font-size:16px}}
.tot b{{display:block;font-size:22px;margin-bottom:4px}}
h2{{font-size:22px;margin:32px 0 14px;padding-bottom:6px;border-bottom:2px solid #1a1a1a}}
.grid{{display:grid;grid-template-columns:repeat(2,1fr);gap:14px}}
@media(min-width:720px){{.grid{{grid-template-columns:repeat(3,1fr);gap:20px}}}}
figure img{{width:100%;aspect-ratio:1;object-fit:cover;border-radius:12px;display:block;background:#eee}}
figcaption{{margin-top:7px;font-size:15px}}
figcaption b{{display:block}}
figcaption small{{display:block;color:#666;font-size:14px}}
figcaption em{{font-style:normal;white-space:nowrap;font-weight:600;color:#1a1a1a;margin-left:4px}}
.rules{{margin-top:32px;background:#f0ede7;border-radius:16px;padding:20px 22px}}
.rules h3{{font-size:20px;margin-bottom:8px}}
.rules li{{margin:4px 0 4px 20px;font-size:16px}}
.foot{{margin-top:16px;font-size:13px;color:#999}}
{nascondi}
</style></head><body><main>
<header><span class="brand">House of Creators</span><div class="lang" role="group" aria-label="Language">{bottoni}</div></header>
<h1>{tr(lambda t: t['titolo'])}</h1>
<p class="sub">{tr(lambda t: t['sub'])}</p>
<div class="tot">{tr(lambda t: t['totale'])}</div>
<h2>{tr(lambda t: t['sez_volto'])}</h2><div class="grid">{volto}</div>
<h2>{tr(lambda t: t['sez_fisico'])}</h2><div class="grid">{fisico}</div>
<div class="rules"><h3>{tr(lambda t: t['regole_t'])}</h3>{regole}</div>
<p class="foot">{tr(lambda t: t['piede'])}</p>
</main>
<script>
(function(){{
  var TITLE={TITOLI!r}, root=document.documentElement,
      btns=[].slice.call(document.querySelectorAll('.lang button'));
  function set(l){{
    root.className='l-'+l; root.lang=l; document.title=TITLE[l];
    btns.forEach(function(b){{b.setAttribute('aria-pressed', b.dataset.l===l)}});
    try{{history.replaceState(null,'','?l='+l)}}catch(e){{}}
  }}
  btns.forEach(function(b){{b.onclick=function(){{set(b.dataset.l)}}}});
  var q=new URLSearchParams(location.search).get('l'),
      nav=(navigator.language||'').slice(0,2);
  set(TITLE[q]?q:(TITLE[nav]?nav:'en'));
}})();
</script>
</body></html>"""


if __name__ == "__main__":
    (OUT / "img").mkdir(parents=True, exist_ok=True)
    for img in VOLTO + FISICO:
        shutil.copy(QUI / f"{img}.jpg", OUT / "img" / f"{img}.jpg")
    (OUT / "index.html").write_text(pagina(), encoding="utf-8")
    print("ok", OUT / "index.html")
