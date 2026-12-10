# Flight Radar

A live flight radar in the browser: pick an airport by ICAO code or use your own location, and watch nearby aircraft move on a map in real time.

> Status: work in progress. The radar view works; polish and extra flight details are still being added.

<!-- TODO (Dinis): add a screenshot of the radar view here -->

## How it works

- **Airport view** (`/view/airport/:icao`) — looks up the airport (name/coordinates) via the airport-data.com API, then centres the radar on it
- **Location view** (`/view/location/:coords`) — centres the radar on given coordinates, with a geolocate control on the map
- The Express server proxies live traffic from the [adsb.fi](https://opendata.adsb.fi) open ADS-B feed (`/api/flights/:coords` — latitude, longitude, radius), so the browser only talks to this app
- Aircraft are drawn as rotating markers on a MapLibre map and updated as new positions arrive; markers for flights that leave the area are removed

## Tech stack

- **Backend:** Node.js + Express (API proxy)
- **Frontend:** Vanilla HTML/CSS/JavaScript + MapLibre GL
- **Data:** adsb.fi open data (live ADS-B), airport-data.com (airport lookup)

## Run it locally

```bash
git clone https://github.com/dinisduarte220/flights_radar.git
cd flights_radar
npm install
node server.js   # http://localhost:3000
```

Then open e.g. `http://localhost:3000/view/airport/LPPT` (Lisbon). `PORT` can be set in a `.env` file; no API keys are required for the data sources above.

## Project structure

```
server.js                          Express server + /api/airport and /api/flights proxies
public/index.html                  Landing page
public/endpoints/view/             Radar map view
public/shared/                     Shared API helpers and UI bits
```

## Author

Built by [Dinis Duarte](https://github.com/dinisduarte220) — aviation enthusiast and Computer Engineering graduate from Lisbon.
