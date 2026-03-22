function normalizeText(text){
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function pickBestResult(results, query){
  if(!results || results.length === 0) return null
  const q = normalizeText(query)
  const tokens = q.split(/[^a-z0-9]+/).filter(Boolean)
  if(tokens.length === 0) return results[0]

  let best = results[0]
  let bestScore = -1

  for(const r of results){
    const label = normalizeText(r.display_name)
    let score = 0
    for(const t of tokens){
      if(label.includes(t)) score += 1
    }
    if(score > bestScore){
      best = r
      bestScore = score
    }
  }

  return best
}

export async function geocodeAddress(address){
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=8&addressdetails=1&q=${encodeURIComponent(address)}`
  const res = await fetch(url, { headers: { 'Accept-Language': 'en' } })
  if(!res.ok) throw new Error('Geocode failed')
  const data = await res.json()
  if(!data || data.length === 0) return null
  const picked = pickBestResult(data, address)
  return { lat: parseFloat(picked.lat), lon: parseFloat(picked.lon), display_name: picked.display_name }
}
