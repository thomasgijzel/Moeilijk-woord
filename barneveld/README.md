# Barneveld op de fiets

Een 3D-wereld van 1,2 × 1,2 km rond de Valkappel in Barneveld, gemaakt uit open data. Je fietst er vrij rond of rijdt een bezorgrit langs vijf adressen op tijd.

**Besturing:** pijltjes of WASD, Shift voor trapondersteuning, spatie remt, C wisselt het beeld, B is de bel. Op de telefoon stuur je links en trap je rechts.

**Starten:** `python3 -m http.server` in deze map en open `http://localhost:8000`. Op GitHub Pages werkt het zonder meer. Dubbelklikken op `index.html` werkt niet, omdat de browser dan geen data mag laden.

## Wat is echt en wat is geschat

| Onderdeel | Bron |
| --- | --- |
| Wegen, stoepen, fietspaden, parkeervakken, water, hekken, lantaarns | BGT (PDOK) |
| Gebouwen met hoogte en dakvorm | 3DBAG |
| Kleur van daken, tuinen en velden | Luchtfoto (Beeldmateriaal Nederland via PDOK) |
| Gemeentebomen; overige bomen en tuinstruiken | BGT; toppen in het hoogtemodel AHN |
| Straatnamen, bruggen, soort gebouw | OpenStreetMap via Overture Maps |
| 358 gebouwen die nieuwer zijn dan de hoogtemeting | Plattegrond echt (OpenStreetMap), hoogte en dak geschat |
| Ramen, deuren, steenkleur | Verzonnen; de steenkleur hangt af van het bouwjaar |
| Geparkeerde auto's | Vakken echt, bezetting willekeurig |

Het terrein is vlak; in dit gebied is het echte hoogteverschil ongeveer twee meter.

## Uitbreiden

Een ander of groter gebied is een kwestie van andere getallen (`--grootte` in veelvouden van 200 meter):

```
pip install pyarrow shapely pyproj numpy scipy pillow mapbox_earcut tifffile imagecodecs
python tools/download_overture.py bron 5.5660,52.1205,5.5900,52.1365
python tools/download_nl.py bron --lat 52.128 --lon 5.578 --grootte 1200
python tools/build_world.py bron --lat 52.128 --lon 5.578 --grootte 1200
```

De wereld bestaat uit blokken van 200 meter. Luchtfoto's laden pas in de buurt, de rest van de data nog in een keer; voor heel Barneveld moet `wereld.bin` ook per blok geladen worden.

- `tools/build_world.py`: bronnen omzetten naar `data/`
- `main.js`: laden, fietsen, camera, bezorgrit
- `materialen.js`: gevels, daken, bestrating, bomen, auto's
- `fiets.js`: fiets en fietser

## Bronvermelding

Luchtfoto: Beeldmateriaal Nederland (CC BY 4.0). BGT en AHN: via PDOK. Gebouwen: © 3DBAG door tudelft3d en 3DGI (CC BY 4.0). Straatgegevens: © OpenStreetMap-bijdragers (ODbL), Overture Maps Foundation. 3D-bibliotheek: three.js (MIT).
