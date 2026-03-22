/**
 * Performance Optimization Utility
 * Includes caching, debouncing, lazy loading, and memory management
 */

// Debounce function for input events
export function debounce(func, wait) {
  let timeout
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout)
      func(...args)
    }
    clearTimeout(timeout)
    timeout = setTimeout(later, wait)
  }
}

// Throttle function for scroll/resize events
export function throttle(func, limit) {
  let inThrottle
  return function (...args) {
    if (!inThrottle) {
      func.apply(this, args)
      inThrottle = true
      setTimeout(() => (inThrottle = false), limit)
    }
  }
}

// Simple memoization cache
export const createCache = () => {
  const cache = new Map()
  return {
    get: (key) => cache.get(key),
    set: (key, value) => cache.set(key),
    clear: () => cache.clear(),
    delete: (key) => cache.delete(key)
  }
}

// Compress large objects for storage
export function compressData(data) {
  try {
    return JSON.stringify(data)
  } catch (e) {
    console.error('Compression failed:', e)
    return null
  }
}

// Safely parse compressed data
export function decompressData(compressed) {
  try {
    return JSON.parse(compressed)
  } catch (e) {
    console.error('Decompression failed:', e)
    return null
  }
}

// Batch update operations to reduce renders
export function batchUpdates(updates) {
  const batched = []
  for (const update of updates) {
    batched.push(update)
  }
  return batched
}

// Lazy load images
export function observeImages() {
  if ('IntersectionObserver' in window) {
    const imageObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const img = entry.target
          img.src = img.dataset.src
          img.classList.remove('lazy')
          imageObserver.unobserve(img)
        }
      })
    })

    return imageObserver
  }
}

// Optimize localStorage usage
export const storageManager = {
  setItem: (key, value, maxSize = 1024 * 100) => {
    try {
      const serialized = JSON.stringify(value)
      if (serialized.length > maxSize) {
        console.warn(`Data for ${key} exceeds ${maxSize} bytes`)
        return false
      }
      localStorage.setItem(key, serialized)
      return true
    } catch (e) {
      console.error('Storage error:', e)
      return false
    }
  },
  getItem: (key, defaultValue = null) => {
    try {
      const item = localStorage.getItem(key)
      return item ? JSON.parse(item) : defaultValue
    } catch (e) {
      console.error('Storage error:', e)
      return defaultValue
    }
  },
  removeItem: (key) => {
    try {
      localStorage.removeItem(key)
      return true
    } catch (e) {
      console.error('Storage error:', e)
      return false
    }
  },
  clear: () => {
    try {
      localStorage.clear()
      return true
    } catch (e) {
      console.error('Storage error:', e)
      return false
    }
  }
}

// Performance monitoring
export const performanceMonitor = {
  metrics: {},
  
  start: (label) => {
    performanceMonitor.metrics[label] = performance.now()
  },
  
  end: (label) => {
    if (performanceMonitor.metrics[label]) {
      const duration = performance.now() - performanceMonitor.metrics[label]
      console.log(`${label}: ${duration.toFixed(2)}ms`)
      delete performanceMonitor.metrics[label]
      return duration
    }
  },
  
  measure: (label, func) => {
    const start = performance.now()
    const result = func()
    const duration = performance.now() - start
    console.log(`${label}: ${duration.toFixed(2)}ms`)
    return result
  }
}

// Remove unused data from localStorage periodically
export function cleanupOldData(olderThanDays = 30) {
  try {
    const now = Date.now()
    const maxAge = olderThanDays * 24 * 60 * 60 * 1000
    
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      const value = localStorage.getItem(key)
      
      try {
        const data = JSON.parse(value)
        if (data.timestamp && (now - data.timestamp) > maxAge) {
          localStorage.removeItem(key)
        }
      } catch (e) {
        // Not JSON, skip
      }
    }
  } catch (e) {
    console.error('Cleanup failed:', e)
  }
}

// Image compression for photos
export async function compressImage(file, quality = 0.8) {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload = (event) => {
      const img = new Image()
      img.src = event.target.result
      img.onload = () => {
        const canvas = document.createElement('canvas')
        const maxWidth = 1200
        const maxHeight = 1200
        let width = img.width
        let height = img.height

        if (width > height) {
          if (width > maxWidth) {
            height *= maxWidth / width
            width = maxWidth
          }
        } else {
          if (height > maxHeight) {
            width *= maxHeight / height
            height = maxHeight
          }
        }

        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, width, height)
        
        resolve(canvas.toDataURL('image/jpeg', quality))
      }
    }
  })
}

// Batch process large datasets
export function* batchIterator(array, batchSize = 100) {
  for (let i = 0; i < array.length; i += batchSize) {
    yield array.slice(i, i + batchSize)
  }
}

// Memory-efficient data filtering
export function filterLarge(data, predicate, batchSize = 1000) {
  const results = []
  for (const batch of batchIterator(data, batchSize)) {
    results.push(...batch.filter(predicate))
  }
  return results
}
