// EuroScope-style radar mode. Active when Definições > Identificadores = "Radar".
// Load AFTER script.js: it wraps updateFlights() and saveSettings().

const assumedFlights = new Set()   // click a target to assume / release
const tagOffsets = new Map()       // tags the user has dragged
const SVG_NS = 'http://www.w3.org/2000/svg'
const TRANSITION_ALT = 4000        // LPPT; below this show A40 instead of FL

const isRadarMode = () =>
  JSON.parse(localStorage.getItem('settings'))?.planes_icon === 'point'

// ---------- Basemap: cover the normal map, keep only coastline and borders ----------
function setRadarBasemap(on) {
  if (!map) return
  const ids = ['es_bg', 'es_coast', 'es_border']
  try {
    if (!on) return ids.forEach(id => map.getLayer(id) && map.removeLayer(id))
    if (map.getLayer('es_bg')) return

    const layers = map.getStyle().layers
    const water = layers.find(l => l.type === 'fill' && /water/i.test(l['source-layer']))
    const border = layers.find(l => l.type === 'line' && /admin|boundar/i.test(l['source-layer']))

    map.addLayer({ id: 'es_bg', type: 'background', paint: { 'background-color': '#46494d' } })
    ;[[water, 'es_coast'], [border, 'es_border']].forEach(([base, id]) => {
      if (!base) return
      map.addLayer({
        id, type: 'line', source: base.source, 'source-layer': base['source-layer'],
        paint: { 'line-color': '#777b7e', 'line-width': 1 }
      })
    })
    // Keep the range circle above the cover
    ;['radar_radius', 'radar_radius_outline'].forEach(id => map.getLayer(id) && map.moveLayer(id))
  } catch (error) {
    // Style not loaded yet: the next update retries
  }
}

// ---------- Target and tag ----------
function formatLevel(feet) {
  if (feet === 'ground') return 'GND'
  if (!Number.isFinite(feet)) return ''
  return feet < TRANSITION_ALT
    ? 'A' + String(Math.round(feet / 100)).padStart(2, '0')
    : String(Math.round(feet / 100)).padStart(3, '0')
}

function tagLines(f) {
  const arrow = f.rate > 300 ? '↑' : f.rate < -300 ? '↓' : ''
  const selected = Math.abs(f.ap_altitude - f.altitude) > 200 ? formatLevel(f.ap_altitude) : ''
  const speed = Number.isFinite(f.ground_speed) ? 'N' + Math.round(f.ground_speed) : ''
  const lines = [
    f.callsign || f.icao.toUpperCase(),
    [formatLevel(f.altitude), arrow, selected, speed, f.model].filter(Boolean).join(' ')
  ]
  if (['7500', '7600', '7700'].includes(f.squawk)) lines.unshift('EMG ' + f.squawk)
  return lines
}

function createTarget(icao) {
  const el = document.createElement('div')
  el.className = 'es_target'
  // .airplane_line is hidden; the zoom handler in script.js expects it
  el.innerHTML = `
    <svg class="es_svg" width="1" height="1">
      <line class="es_trail"/>
      <line class="es_leader"/>
      <line class="es_nose" y1="4" y2="10"/>
      <g class="es_symbol">
        <circle class="es_hit" r="10"/>
        <circle r="4.5"/>
        <circle class="es_ring" r="8"/>
        <rect class="es_square" x="-4.5" y="-4.5" width="9" height="9"/>
        <circle class="es_dot" r="1"/>
      </g>
    </svg>
    <div class="es_tag"></div>
    <i class="airplane_line" hidden></i>`

  el.querySelector('.es_symbol').addEventListener('click', () => {
    assumedFlights.has(icao) ? assumedFlights.delete(icao) : assumedFlights.add(icao)
    paintTarget(el, existingFlights.get(icao))
  })

  const tag = el.querySelector('.es_tag')
  // Stop the map from panning while the tag is dragged
  ;['mousedown', 'touchstart'].forEach(type => tag.addEventListener(type, e => e.stopPropagation()))
  tag.addEventListener('pointerdown', e => {
    tag.setPointerCapture(e.pointerId)
    const start = tagOffsets.get(icao) || { x: 22, y: 8 }
    const dx = e.clientX - start.x, dy = e.clientY - start.y
    tag.onpointermove = move => {
      tagOffsets.set(icao, { x: move.clientX - dx, y: move.clientY - dy })
      placeTag(el, icao)
    }
    tag.onpointerup = tag.onpointercancel = () => { tag.onpointermove = null }
  })
  return el
}

function placeTag(el, icao) {
  const { x, y } = tagOffsets.get(icao) || { x: 22, y: 8 }
  const tag = el.querySelector('.es_tag')
  tag.style.left = `${x}px`
  tag.style.top = `${y}px`
  const leader = el.querySelector('.es_leader')
  leader.setAttribute('x2', x > 0 ? x - 2 : x + tag.offsetWidth + 2)
  leader.setAttribute('y2', y + 7)
}

function paintTarget(el, f) {
  if (!f) return
  el.classList.toggle('assumed', assumedFlights.has(f.icao))
  el.classList.toggle('ground', f.altitude === 'ground')

  const heading = f.track ?? f.heading
  const rad = heading * Math.PI / 180
  const length = Math.min((f.ground_speed || 0) / 10, 60)
  const trail = el.querySelector('.es_trail')     // ahead of the aircraft
  trail.setAttribute('x2', Math.sin(rad) * length)
  trail.setAttribute('y2', -Math.cos(rad) * length)
  el.querySelector('.es_nose').setAttribute('transform', `rotate(${heading})`)

  el.querySelector('.es_tag').replaceChildren(...tagLines(f).map(text => {
    const row = document.createElement('div')
    row.textContent = text
    if (text.startsWith('EMG')) row.className = 'es_emergency'
    return row
  }))
  placeTag(el, f.icao)
}

function drawRadarFlights() {
  existingFlights.forEach(f => {
    let marker = existingMarkers.get(f.icao)
    if (!marker) {
      marker = new maplibregl.Marker({ element: createTarget(f.icao), anchor: 'center' })
        .setLngLat([f.longitude, f.latitude])
        .addTo(map)
      existingMarkers.set(f.icao, marker)
    }
    paintTarget(marker.getElement(), f)
    animateFlight(marker, f.latitude, f.longitude, f.target_latitude, f.target_longitude, 4500)
  })
}

// ---------- Hook into the existing code ----------
const drawIconFlights = updateFlights
updateFlights = function () {
  const radar = isRadarMode()
  // Drop markers that belong to the other mode
  existingMarkers.forEach((marker, icao) => {
    if (marker.getElement().classList.contains('es_target') !== radar) {
      marker.remove()
      existingMarkers.delete(icao)
    }
  })
  document.body.classList.toggle('radar_mode', radar)
  setRadarBasemap(radar)
  radar ? drawRadarFlights() : drawIconFlights()
}

const saveIconSettings = saveSettings
saveSettings = function () {
  saveIconSettings()
  updateFlights()
}

// ---------- Smooth movement (both modes) ----------
const positionAge = new Map()   // seconds since each aircraft's last position
const frames = new WeakMap()    // one running animation per marker

const fetchFlights = getFlightsData
getFlightsData = async function (...args) {
  const data = await fetchFlights(...args)
  data.ac?.forEach(a => positionAge.set(a.hex, a.seen_pos ?? 0))
  return data
}

animateFlight = function (marker, startLat, startLon, targetLat, targetLon, duration) {
  // Without this MapLibre snaps to whole pixels, so slow targets move in steps
  marker.setSubpixelPositioning(true)

  // Aim where the aircraft should be when this animation ends
  const travel = duration + 500
  const icao = [...existingMarkers].find(([, m]) => m === marker)?.[0]
  const f = existingFlights.get(icao)
  let lat = targetLat, lon = targetLon
  if (f && f.ground_speed && f.track != null) {
    const seconds = Math.min(positionAge.get(icao) ?? 0, 15) + travel / 1000
    const degrees = f.ground_speed * seconds / 3600 / 60   // 1 NM = 1 arc minute
    const rad = f.track * Math.PI / 180
    lat += degrees * Math.cos(rad)
    lon += degrees * Math.sin(rad) / Math.cos(targetLat * Math.PI / 180)
  }

  // Start where the marker is now, so it never jumps back to an old fix
  cancelAnimationFrame(frames.get(marker))
  const from = marker.getLngLat()
  const startTime = performance.now()
  function step(now) {
    const progress = Math.max(0, Math.min((now - startTime) / travel, 1))
    marker.setLngLat([from.lng + (lon - from.lng) * progress, from.lat + (lat - from.lat) * progress])
    if (progress < 1) frames.set(marker, requestAnimationFrame(step))
  }
  frames.set(marker, requestAnimationFrame(step))
}
