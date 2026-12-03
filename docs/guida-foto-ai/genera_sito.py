"""Guida foto per il sosia AI — versione SITO (una pagina, scelta lingua ES/EN/IT).

Dal 03/12/2026 i TESTI si modificano in HOC Pro: https://houseofcreators.app/admin/guida-foto
(KV welcome:guida-foto). La pagina li legge all'apertura da /api/guida-foto, che sul dominio welcome è
un rewrite verso https://houseofcreators.app/api/public/guida-foto (hoc-offerte/vercel.json).
Se HOC Pro non risponde entro 3 s, mostra i testi di riserva scritti qui dentro (dizionario T di
genera.py): quindi rigenerare questo file serve solo se cambiano struttura, stile o foto.

Uso: python3 genera_sito.py → sito/index.html + sito/img/, da copiare in
~/Documents/progetti/hoc-offerte/public/guida-foto/ e pubblicare su Vercel.
Lingua: ?l=es|en|it nel link, altrimenti quella del telefono, altrimenti inglese.
Il **grassetto** → <b> è la stessa regola di testoHtml in src/lib/guida-foto-core.js: tenerle uguali.
"""
import json
import pathlib
import re
import shutil

from genera import FISICO, T, VOLTO

QUI = pathlib.Path(__file__).resolve().parent
OUT = QUI / "sito"
LINGUE = ["es", "en", "it"]
NOMI = {"es": "Español", "en": "English", "it": "Italiano"}


def _md(s):
    return re.sub(r"<b>(.*?)</b>", r"**\1**", s)


def _voce(p):
    testo, _, num = p[1].rpartition(" · ")
    return {"titolo": p[0], "dettaglio": testo, "quante": num}


def riserva():
    """I testi di T nella stessa forma che restituisce HOC Pro."""
    return {l: {
        "titolo": T[l]["titolo"], "sottotitolo": _md(T[l]["sub"]), "totale": _md(T[l]["totale"]),
        "sez_volto": T[l]["sez_volto"], "sez_fisico": T[l]["sez_fisico"],
        "volto": [_voce(p) for p in T[l]["volto"]], "fisico": [_voce(p) for p in T[l]["fisico"]],
        "regole_titolo": T[l]["regole_t"], "regole": [_md(r) for r in T[l]["regole"]], "piede": T[l]["piede"],
    } for l in LINGUE}


def pagina():
    bottoni = "".join(f'<button data-l="{l}">{NOMI[l]}</button>' for l in LINGUE)
    nascondi = " ".join(f'html.l-{l} .t:not(.{l}){{display:none}}' for l in LINGUE)
    dati = json.dumps(riserva(), ensure_ascii=False).replace("</", "<\\/")
    return f"""<!DOCTYPE html>
<html lang="en" class="l-en attesa"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<base href="/guida-foto/">
<title>{T['en']['titolo']}</title>
<style>
*{{box-sizing:border-box;margin:0;padding:0}}
body{{font-family:-apple-system,"Helvetica Neue",Arial,sans-serif;color:#1a1a1a;background:#faf9f7;line-height:1.4}}
main{{max-width:980px;margin:0 auto;padding:20px 18px 48px}}
html.attesa #c{{visibility:hidden}}
header{{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}}
.brand{{font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#888}}
.lang{{display:flex;border:1px solid #ddd;border-radius:999px;padding:3px;gap:2px;background:#fff}}
.lang button{{font:600 13px inherit;font-family:inherit;background:transparent;color:#777;border:0;padding:7px 12px;border-radius:999px;cursor:pointer}}
.lang button[aria-pressed="true"]{{background:#1a1a1a;color:#fff}}
h1{{font-size:clamp(28px,6vw,42px);letter-spacing:-.02em;margin-top:22px}}
.sub{{font-size:17px;color:#555;margin-top:8px}}
.tot{{margin-top:18px;background:#1a1a1a;color:#fff;border-radius:16px;padding:18px 20px;font-size:16px}}
.tot b:first-child{{display:block;font-size:22px;margin-bottom:4px}}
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
<div id="c"></div>
</main>
<script>
(function(){{
  var RISERVA={dati}, LINGUE={json.dumps(LINGUE)}, VOLTO={json.dumps(VOLTO)}, FISICO={json.dumps(FISICO)};
  var root=document.documentElement, c=document.getElementById('c'), L=null, cur='en',
      btns=[].slice.call(document.querySelectorAll('.lang button'));
  var ESC={{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}};
  function esc(v){{return String(v==null?'':v).replace(/[&<>"']/g,function(ch){{return ESC[ch]}})}}
  function md(v){{return esc(v).replace(/\\*\\*([^*]+?)\\*\\*/g,'<b>$1</b>').replace(/\\n/g,'<br>')}}
  function tr(f,tag){{tag=tag||'span';return LINGUE.map(function(l){{return '<'+tag+' class="t '+l+'">'+f(L[l]||{{}})+'</'+tag+'>'}}).join('')}}
  function card(img,k,i,n){{
    return '<figure><img src="img/'+img+'.jpg" alt="" loading="lazy"><figcaption><b>'+n+' · '+
      tr(function(t){{return esc(((t[k]||[])[i]||{{}}).titolo)}})+'</b><small>'+
      tr(function(t){{var v=(t[k]||[])[i]||{{}};return esc(v.dettaglio)+(v.quante?'<em>'+esc(v.quante)+'</em>':'')}})+'</small></figcaption></figure>';
  }}
  function render(dati){{
    L=dati;
    c.innerHTML='<h1>'+tr(function(t){{return md(t.titolo)}})+'</h1>'+
      '<p class="sub">'+tr(function(t){{return md(t.sottotitolo)}})+'</p>'+
      '<div class="tot">'+tr(function(t){{return md(t.totale)}})+'</div>'+
      '<h2>'+tr(function(t){{return esc(t.sez_volto)}})+'</h2><div class="grid">'+VOLTO.map(function(img,i){{return card(img,'volto',i,i+1)}}).join('')+'</div>'+
      '<h2>'+tr(function(t){{return esc(t.sez_fisico)}})+'</h2><div class="grid">'+FISICO.map(function(img,i){{return card(img,'fisico',i,VOLTO.length+i+1)}}).join('')+'</div>'+
      '<div class="rules"><h3>'+tr(function(t){{return esc(t.regole_titolo)}})+'</h3>'+
      tr(function(t){{return '<ul>'+(t.regole||[]).map(function(r){{return '<li>'+md(r)+'</li>'}}).join('')+'</ul>'}},'div')+'</div>'+
      '<p class="foot">'+tr(function(t){{return md(t.piede)}})+'</p>';
    set(cur); root.classList.remove('attesa');
  }}
  function set(l){{
    cur=l; root.classList.remove('l-es','l-en','l-it'); root.classList.add('l-'+l); root.lang=l;
    if(L&&L[l]) document.title=String(L[l].titolo||'').replace(/\\*\\*/g,'');
    btns.forEach(function(b){{b.setAttribute('aria-pressed', b.dataset.l===l)}});
    try{{history.replaceState(null,'','?l='+l)}}catch(e){{}}
  }}
  btns.forEach(function(b){{b.onclick=function(){{set(b.dataset.l)}}}});
  var q=new URLSearchParams(location.search).get('l'), nav=(navigator.language||'').slice(0,2);
  set(LINGUE.indexOf(q)>=0?q:(LINGUE.indexOf(nav)>=0?nav:'en'));
  var fatto=false;
  function usa(dati){{if(fatto)return;fatto=true;render(dati)}}
  setTimeout(function(){{usa(RISERVA)}},3000);
  fetch('/api/guida-foto',{{cache:'no-cache'}}).then(function(r){{return r.ok?r.json():null}})
    .then(function(d){{var ok=d&&d.lingue&&LINGUE.every(function(l){{return d.lingue[l]&&d.lingue[l].titolo}});usa(ok?d.lingue:RISERVA)}})
    .catch(function(){{usa(RISERVA)}});
}})();
</script>
</body></html>"""


if __name__ == "__main__":
    (OUT / "img").mkdir(parents=True, exist_ok=True)
    for img in VOLTO + FISICO:
        shutil.copy(QUI / f"{img}.jpg", OUT / "img" / f"{img}.jpg")
    (OUT / "index.html").write_text(pagina(), encoding="utf-8")
    print("ok", OUT / "index.html")
