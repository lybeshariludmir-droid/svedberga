export function startOfMonth(date){
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

export function addDays(date, days){
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

// ISO week number (ISO-8601)
export function isoWeekNumber(date){
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNum = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(),0,1))
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1)/7)
  return weekNo
}

export function formatYMD(date){
  return date.toISOString().slice(0,10)
}

// Compute Easter Sunday for a given year (Anonymous Gregorian algorithm)
export function easterDate(year){
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(Date.UTC(year, month - 1, day))
}

function addDaysUTC(date, days){
  const d = new Date(date)
  d.setUTCDate(d.getUTCDate() + days)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}

export function swedishHolidays(year){
  const easter = easterDate(year)
  const holidays = {}
  function put(d, name){ holidays[formatYMD(d)] = name }

  // Fixed date holidays
  put(new Date(year,0,1), "Nyårsdagen") // Jan 1
  put(new Date(year,0,6), "Trettondedag jul") // Epiphany Jan 6
  put(new Date(year,4,1), "Första maj") // May 1
  put(new Date(year,5,6), "Sveriges nationaldag") // June 6
  put(new Date(year,11,25), "Juldagen") // Dec 25
  put(new Date(year,11,26), "Annandag jul") // Dec 26

  // Midsummer's Eve: Friday between June 19-25 -> Midsummer Day is Saturday
  for(let d=19; d<=25; d++){
    const dt = new Date(year,5,d)
    if(dt.getDay() === 5){ put(dt, "Midsommarafton"); put(new Date(year,5,d+1), "Midsommardagen"); break }
  }

  // Good Friday (easter -2), Easter Monday (easter +1)
  put(addDaysUTC(easter, -2), "Långfredagen")
  put(addDaysUTC(easter, 0), "Påskdagen")
  put(addDaysUTC(easter, 1), "Annandag påsk")

  // Ascension Day (easter +39)
  put(addDaysUTC(easter, 39), "Kristi himmelsfärdsdag")

  // Pentecost (easter +49)
  put(addDaysUTC(easter, 49), "Pingstdagen")

  // All Saints' Day: first Saturday in November
  for(let d=1; d<=7; d++){
    const dt = new Date(year,10,d)
    if(dt.getDay() === 6){ put(dt, "Alla helgons dag"); break }
  }

  return holidays
}
