import React, { useEffect, useState, useRef } from 'react'
import { scopedKey } from '../utils/tenantStorage'

const KEY_PREFIX = 'sved_quicknotes'

export default function QuickNotes({ username }){
  const storageKey = scopedKey(`${KEY_PREFIX}_${username || 'guest'}`)
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(storageKey) || ''
    } catch(e){ return '' }
  })

  const savedRef = useRef(true)

  useEffect(() => {
    try{
      setValue(localStorage.getItem(storageKey) || '')
      savedRef.current = true
    }catch(e){
      setValue('')
    }
  }, [storageKey])

  useEffect(()=>{
    const id = setInterval(()=>{
      try{
        localStorage.setItem(storageKey, value)
        savedRef.current = true
      }catch(e){}
    }, 1000)
    return ()=> clearInterval(id)
  }, [value, storageKey])

  function onChange(e){
    setValue(e.target.value)
    savedRef.current = false
  }

  return (
    <div className="quick-notes">
    <h4>Quick Notes {username ? `— ${username}` : ''}</h4>
      <textarea placeholder="Shënime... (auto-save)
" value={value} onChange={onChange}></textarea>
      <div style={{fontSize:12,color:'#666',marginTop:6}}>{savedRef.current ? 'Saved' : 'Saving...'}</div>
    </div>
  )
}
