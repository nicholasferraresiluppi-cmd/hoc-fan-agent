"""Guida foto per il sosia AI di una modella — genera HTML + PNG in IT / EN / ES.

Uso: python3 genera.py   (serve Google Chrome installato)
Le foto d'esempio (v*.jpg volto, c*.jpg fisico) sono di una donna INVENTATA,
generata su Higgsfield (nano_banana_2), non di una persona reale.
"""
import pathlib
import subprocess

QUI = pathlib.Path(__file__).resolve().parent
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

VOLTO = ["v1", "v2", "v3", "v4", "v5", "v6"]
FISICO = ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9"]

T = {
    "it": {
        "titolo": "Foto per la tua versione AI",
        "sub": "Ci servono <b>30-40 tue foto</b>, varie: volto e fisico. Queste sono d'esempio "
               "(una modella generata con l'AI): copia il tipo di foto, non la posa esatta.",
        "totale": "<b>In tutto: 30-40 foto.</b> Qui sotto ci sono 15 tipi di foto: per ognuno ne servono 2-3 diverse (il numero è scritto sotto ogni esempio). Se ne hai di più, mandale pure fino a 50: scegliamo noi le migliori.",
        "sez_volto": "Volto",
        "sez_fisico": "Fisico · figura intera",
        "volto": [
            ("Di fronte", "luce naturale, senza filtri · 5-6 foto"),
            ("Tre quarti", "girata a destra e a sinistra · 4-6"),
            ("Di profilo", "tutti e due i lati · 2-4"),
            ("Sorriso", "sorriso aperto e sorriso leggero · 3-4"),
            ("Sera / luce calda", "in casa, con una lampada · 2-3"),
            ("Fuori, di giorno", "strada, parco, balcone · 2-3"),
        ],
        "fisico": [
            ("Di fronte", "vestiti aderenti, braccia lungo i fianchi · 3-4"),
            ("Di profilo", "in piedi, tutto il corpo · 2-3"),
            ("Di schiena", "in piedi, tutto il corpo · 2"),
            ("Con un vestito", "aderente, figura intera · 2-3"),
            ("Selfie allo specchio", "figura intera, abbigliamento sportivo · 2-3"),
            ("Costume da bagno", "piscina, mare o in casa · 2-3"),
            ("Seduta", "divano o sedia, corpo intero · 2"),
            ("Mentre cammini", "fuori, di giorno · 1-2"),
            ("Tre quarti", "mano sul fianco, jeans · 2"),
        ],
        "regole_t": "Importante",
        "regole": [
            "Da sola nella foto: niente altre persone.",
            "Sfondo il più semplice e in ordine possibile (un muro, una stanza sistemata): niente confusione dietro di te, così l'AI legge bene le forme del viso e del corpo.",
            "Per le foto del fisico vestiti aderenti, non larghi: si devono vedere le forme.",
            "Niente filtri, niente occhiali da sole, niente che copra il viso.",
            "Foto recenti (ultimo anno) e ben nitide.",
            "Capelli in modi diversi: sciolti, raccolti, coda.",
            "Mandale <b>come documento</b> su WhatsApp o via Google Drive, non come foto (WhatsApp le comprime).",
        ],
        "piede": "Le foto d'esempio non sono di una persona reale.",
    },
    "en": {
        "titolo": "Photos for your AI version",
        "sub": "We need <b>30-40 photos of you</b>, varied: face and body. These are examples "
               "(an AI-generated model): copy the type of photo, not the exact pose.",
        "totale": "<b>In total: 30-40 photos.</b> Below are 15 types of photo: for each one we need 2-3 different shots (the number is under each example). If you have more, send up to 50: we'll pick the best.",
        "sez_volto": "Face",
        "sez_fisico": "Body · full figure",
        "volto": [
            ("Straight on", "natural light, no filters · 5-6 photos"),
            ("Three-quarter", "turned right and left · 4-6"),
            ("Profile", "both sides · 2-4"),
            ("Smiling", "big smile and soft smile · 3-4"),
            ("Evening / warm light", "indoors, with a lamp · 2-3"),
            ("Outside, daytime", "street, park, balcony · 2-3"),
        ],
        "fisico": [
            ("Front", "fitted clothes, arms by your sides · 3-4"),
            ("Side", "standing, whole body · 2-3"),
            ("Back", "standing, whole body · 2"),
            ("In a dress", "fitted, full figure · 2-3"),
            ("Mirror selfie", "full figure, sportswear · 2-3"),
            ("Swimsuit", "pool, beach or at home · 2-3"),
            ("Sitting", "sofa or chair, whole body · 2"),
            ("Walking", "outside, daytime · 1-2"),
            ("Three-quarter", "hand on hip, jeans · 2"),
        ],
        "regole_t": "Important",
        "regole": [
            "Only you in the photo: no other people.",
            "Keep the background as simple and tidy as you can (a wall, a neat room): nothing busy behind you, so the AI can read the shape of your face and body.",
            "For body photos wear fitted clothes, not baggy ones: your shape has to show.",
            "No filters, no sunglasses, nothing covering your face.",
            "Recent photos (last year), nice and sharp.",
            "Hair in different ways: down, up, ponytail.",
            "Send them <b>as a document</b> on WhatsApp or via Google Drive, not as a photo (WhatsApp compresses them).",
        ],
        "piede": "The example photos are not of a real person.",
    },
    "es": {
        "titolo": "Fotos para tu versión AI",
        "sub": "Necesitamos <b>30-40 fotos tuyas</b>, variadas: cara y cuerpo. Estas son de ejemplo "
               "(una modelo generada con AI): copiá el tipo de foto, no la pose exacta.",
        "totale": "<b>En total: 30-40 fotos.</b> Abajo hay 15 tipos de foto: de cada uno necesitamos 2-3 distintas (el número está debajo de cada ejemplo). Si tenés más, mandalas hasta 50: nosotros elegimos las mejores.",
        "sez_volto": "Cara",
        "sez_fisico": "Cuerpo · figura entera",
        "volto": [
            ("De frente", "luz natural, sin filtros · 5-6 fotos"),
            ("Tres cuartos", "girada a la derecha y a la izquierda · 4-6"),
            ("De perfil", "los dos lados · 2-4"),
            ("Sonriendo", "sonrisa grande y sonrisa suave · 3-4"),
            ("De noche / luz cálida", "adentro, con una lámpara · 2-3"),
            ("Afuera, de día", "calle, parque, balcón · 2-3"),
        ],
        "fisico": [
            ("De frente", "ropa ajustada, brazos al costado · 3-4"),
            ("De perfil", "parada, cuerpo entero · 2-3"),
            ("De espaldas", "parada, cuerpo entero · 2"),
            ("Con vestido", "ajustado, figura entera · 2-3"),
            ("Selfie al espejo", "figura entera, ropa deportiva · 2-3"),
            ("Traje de baño", "pileta, playa o en casa · 2-3"),
            ("Sentada", "sillón o silla, cuerpo entero · 2"),
            ("Caminando", "afuera, de día · 1-2"),
            ("Tres cuartos", "mano en la cintura, jeans · 2"),
        ],
        "regole_t": "Importante",
        "regole": [
            "Sola en la foto: sin otras personas.",
            "Fondo lo más simple y ordenado posible (una pared, un cuarto prolijo): nada desordenado atrás tuyo, así la AI lee bien las formas de tu cara y tu cuerpo.",
            "Para las fotos de cuerpo, ropa ajustada, no holgada: se tienen que ver tus formas.",
            "Sin filtros, sin anteojos de sol, sin nada que tape la cara.",
            "Fotos recientes (último año) y bien nítidas.",
            "Pelo de distintas formas: suelto, recogido, colita.",
            "Mandalas <b>como documento</b> en WhatsApp o por Google Drive, no como foto (WhatsApp las comprime).",
        ],
        "piede": "Las fotos de ejemplo no son de una persona real.",
    },
}

CSS = """
* { box-sizing: border-box; margin: 0; padding: 0; }
body { width: 1080px; background: #fff; font-family: -apple-system, "Helvetica Neue", Arial, sans-serif; color: #1a1a1a; padding: 56px 56px 40px; }
h1 { font-size: 46px; font-weight: 700; letter-spacing: -0.5px; }
.sub { font-size: 24px; color: #555; margin-top: 10px; line-height: 1.35; }
.tot { margin-top: 22px; background: #1a1a1a; color: #fff; border-radius: 16px; padding: 22px 28px; font-size: 24px; line-height: 1.4; }
.tot b { font-size: 30px; display: block; margin-bottom: 4px; }
h2.sez { font-size: 30px; margin-top: 40px; padding-bottom: 8px; border-bottom: 2px solid #1a1a1a; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 22px; margin-top: 22px; }
.tile img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 14px; display: block; }
.cap { margin-top: 10px; font-size: 21px; line-height: 1.25; }
.cap b { display: block; font-size: 22px; }
.cap span { color: #666; }
.rules { margin-top: 40px; background: #f4f2ee; border-radius: 18px; padding: 30px 34px; }
.rules h2 { font-size: 28px; margin-bottom: 14px; }
.rules li { font-size: 22px; line-height: 1.45; margin-left: 26px; }
.foot { margin-top: 20px; font-size: 18px; color: #888; }
"""


def griglia(foto, voci, partenza):
    celle = []
    for n, (img, (titolo, dett)) in enumerate(zip(foto, voci), start=partenza):
        testo, _, num = dett.rpartition(" · ")
        dett = f'{testo} · <i style="white-space:nowrap;font-style:normal">{num}</i>'
        celle.append(
            f'<div class="tile"><img src="{img}.jpg"><p class="cap">'
            f"<b>{n} · {titolo}</b><span>{dett}</span></p></div>"
        )
    return '<div class="grid">' + "".join(celle) + "</div>"


def pagina(t, lang):
    regole = "".join(f"<li>{r}</li>" for r in t["regole"])
    return f"""<!DOCTYPE html><html lang="{lang}"><head><meta charset="utf-8"><style>{CSS}</style></head><body>
<h1>{t['titolo']}</h1><p class="sub">{t['sub']}</p><div class="tot">{t['totale']}</div>
<h2 class="sez">{t['sez_volto']}</h2>{griglia(VOLTO, t['volto'], 1)}
<h2 class="sez">{t['sez_fisico']}</h2>{griglia(FISICO, t['fisico'], len(VOLTO) + 1)}
<div class="rules"><h2>{t['regole_t']}</h2><ul>{regole}</ul></div>
<p class="foot">{t['piede']}</p>
<div id="fine"></div></body></html>"""


if __name__ == "__main__":
  for lang, t in T.items():
    html = QUI / f"guida-{lang}.html"
    html.write_text(pagina(t, lang), encoding="utf-8")
    png = QUI / f"guida-foto-ai-{lang}.png"
    subprocess.run(
        [CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
         "--force-device-scale-factor=1", "--window-size=1080,3400",
         f"--screenshot={png}", html.as_uri()],
        check=True, capture_output=True,
    )
    print("ok", png.name)
