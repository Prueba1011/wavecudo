# Data licenses

The code is MIT (see `LICENSE`). The data is not: each source keeps its own terms. This file lists what each source says about itself. Where a source file does not state a license, this file says so, and the terms need checking before the data is redistributed.

| Data (file) | Source | License or terms |
|---|---|---|
| Terrain (`assets/data/relieve-fabdem.json`, `assets/dem/S06W081_FABDEM.tif`) | FABDEM V1-2 (Copernicus GLO-30 with buildings and trees removed), Hawker et al. 2022, Environmental Research Letters 17 024016, University of Bristol and Fathom. Public copy on Hugging Face (`pavelzaitsau/fabdem-v12`) of the original from data.bris.ac.uk. | CC BY-NC-SA 4.0. **Non-commercial use only**, with attribution and share-alike. This limits any deployment of the app that uses this terrain. |
| Weather, live and backup (`clima-ahora.json`) | Open-Meteo Forecast API. Past days are model analysis, not stations. | CC BY 4.0, attribution required. |
| Weather 2023 (`clima-piura-2023.json`) | Open-Meteo Historical Weather API (ERA5 and ERA5-Land reanalysis from Copernicus, ECMWF models). | CC BY 4.0, attribution required. |
| Map tiles and street names | OpenStreetMap contributors. Also Nominatim for address search and reverse geocoding. | ODbL 1.0. Attribution "© OpenStreetMap contributors". Nominatim usage policy: at most one request per second, a generic User-Agent. |
| 3D map streets | Esri World Dark Gray Base (Esri, HERE, Garmin, © OpenStreetMap contributors). | Esri's terms for the service. The file does not state a license: check before redistribution. |
| Schools (`lugares-concurridos.geojson`) | MINEDU, Padrón de Servicios Educativos (ESCALE, escale.minedu.gob.pe). | The file does not state a license: check the portal's terms. |
| Health centers (`lugares-concurridos.geojson`) | SUSALUD, RENIPRESS as of 30 Nov 2026 (datosabiertos.gob.pe). | The file does not state a license: check the open data portal's terms. |
| Universities, markets, missing places (`lugares-concurridos.geojson`) | OpenStreetMap, 2 Dec 2026. | ODbL 1.0. |
| Drainage pumps (`bombeo-2026.json`) | Press and agency releases named by key in the file's `fuentes` map (Vivienda, Mindef, Midagri, Sedapal, and others). Flows marked "supuesto" are our assumptions. | Public statements. The file states no license. |
| Blind basins (`cuencas-ciegas.geojson`) | Defensoría del Pueblo 2023, El Tiempo 2023 and 2026, Municipalidad de Piura 2024 and 2026, veeduría de Castilla 2024, a UDEP thesis. Locations are approximate (Nominatim or street crossings). | Public statements. The file states no license. |
| Dengue by district (`dengue-distritos-2026.geojson`) | Minsa, Centro Nacional de Epidemiología (CDC), dengue situation room, week 46 of 2026. District outlines from the same map. | The file does not state a license: check Minsa's terms. |
| Dengue and floods for validation (`validacion-2023.json`, `validacion-ahora.json`) | DIRESA Piura situation reports, ENFEN statement 21-2026, press (La República, Infobae, Caretas, Norte Sostenible, Andina, Canal N), CONIDA map from the International Charter (activation 811). | Public reports and press. The files state no license. Quotes stay with their publishers. |
| Flood extent 2023 (`inundacion-unosat-2023.geojson`) | UNITAR/UNOSAT water extents from Sentinel-2, products EQ20230321PER (22 Mar 2023) and FL20230321PER (1 Apr 2023), via the Humanitarian Data Exchange. Clipped to the block. Not validated in the field. | The file does not state a license: see the license on each HDX dataset page. |
| News found by the daily search (runtime, `news-candidates.json`, private) | Articles found with Firecrawl search and read with its JSON extraction; each candidate keeps its article link and a short quote. Only the places the team approves become reports. | Short factual notes with links and quotes. The articles remain the property of their publishers; Firecrawl's terms of service apply to the calls. |
| News reports (`reports-seed.jsonl`) | 35 reports taken from press articles of 26 Nov to 2 Dec 2026. Each report carries its source link. | Short factual notes with links. The articles remain the property of their publishers. |
| Satellite radar layer (live) | Copernicus Global Flood Monitoring (Sentinel-1), STAC catalog `https://stac.eodc.eu/api/v1`, collection `GFM`. | Copernicus data terms. To be confirmed when the layer is built (spec 4). |
| Mosquito model | Mordecai et al. 2017, PLoS NTD 11(4): e0005568 (supplementary text S2, table B). Human incubation: Chan and Johansson 2012, PLoS ONE 7(11): e50972. | Published parameters, cited. |

Resident reports and photos sent through the app belong to the people who send them. The server keeps them in `DATA_DIR`.
