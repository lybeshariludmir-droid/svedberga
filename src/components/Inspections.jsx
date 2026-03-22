import React, { useState, useEffect } from 'react'
import { readScopedJson, writeScopedJson } from '../utils/tenantStorage'

const STORAGE_KEY = 'sved_inspections'

export default function Inspections() {
  const [inspections, setInspections] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) return JSON.parse(raw)
    } catch (e) {}
    return [
      {
        id: 'i1',
        title: 'Site Inspection - Anders',
        date: '2026-03-03',
        orderId: 'o1',
        status: 'completed',
        questions: [
          { id: 'q1', text: 'Are plants in good condition?', answer: 'yes', type:'yesno', photos:[] },
          { id: 'q2', text: 'Is soil properly prepared?', answer: 'yes', type:'yesno', photos:[] },
          { id: 'q3', text: 'Are there any issues?', answer: 'no', type:'yesno', photos:[] }
        ],
        notes: 'Everything looks good',
        photos: []
      }
    ]
  })

  const [creatingNew, setCreatingNew] = useState(false)
  const [selectedInspection, setSelectedInspection] = useState(null)
  const [templates, setTemplates] = useState(() => {
    try {
      return readScopedJson('sved_inspection_templates', [])
    } catch (e) { return [] }
  })

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(inspections))
    } catch (e) {}
  }, [inspections])

  function createInspection(e) {
    e.preventDefault()
    const formData = new FormData(e.target)
    let questions = []
    const template = formData.get('template')
    if (template) {
      const temp = templates.find(t => t.name === template)
      if (temp) {
        questions = temp.questions.map(q => ({ ...q, id: 'q' + Date.now() + Math.random() }))
      }
    }
    if (questions.length === 0) {
      questions = [
        { id: 'q1', text: 'Site conditions satisfactory?', answer: null, type: 'yesno', photos: [] },
        { id: 'q2', text: 'All materials present?', answer: null, type: 'yesno', photos: [] },
        { id: 'q3', text: 'Safety requirements met?', answer: null, type: 'yesno', photos: [] }
      ]
    }
    const newInspection = {
      id: 'i' + Date.now(),
      title: formData.get('title'),
      date: new Date().toISOString().split('T')[0],
      orderId: formData.get('orderId'),
      status: 'in-progress',
      questions,
      notes: '',
      photos: []
    }
    setInspections([...inspections, newInspection])
    setCreatingNew(false)
    setSelectedInspection(newInspection)
    e.target.reset()
  }

  function updateQuestion(inspectionId, questionId, field, value) {
    setInspections(inspections.map(i => {
      if (i.id === inspectionId) {
        return {
          ...i,
          questions: i.questions.map(q => {
            if (q.id !== questionId) return q
            let updated = { ...q, [field]: value }
            if (field === 'type') {
              updated.answer = null
            }
            return updated
          })
        }
      }
      return i
    }))
  }

  function addQuestion(inspectionId) {
    setInspections(inspections.map(i => {
      if (i.id === inspectionId) {
        return {
          ...i,
          questions: [
            ...i.questions,
            { id: 'q' + Date.now(), text: 'New question?', answer: null, type:'yesno', photos:[] }
          ]
        }
      }
      return i
    }))
  }

  function deleteQuestion(inspectionId, questionId) {
    setInspections(inspections.map(i => {
      if (i.id === inspectionId) {
        return {
          ...i,
          questions: i.questions.filter(q => q.id !== questionId)
        }
      }
      return i
    }))
  }

  function uploadPhotoToQuestion(inspectionId, questionId, file) {
    const reader = new FileReader()
    reader.onload = (e) => {
      setInspections(inspections.map(i => {
        if (i.id === inspectionId) {
          return {
            ...i,
            questions: i.questions.map(q => {
              if (q.id === questionId) {
                const photos = q.photos ? [...q.photos, e.target.result] : [e.target.result]
                return { ...q, photos }
              }
              return q
            })
          }
        }
        return i
      }))
    }
    reader.readAsDataURL(file)
  }

  function updateInspectionNotes(inspectionId, notes) {
    setInspections(inspections.map(i =>
      i.id === inspectionId ? { ...i, notes } : i
    ))
  }

  function moveQuestion(inspectionId, questionId, delta) {
    setInspections(inspections.map(i => {
      if (i.id !== inspectionId) return i
      const idx = i.questions.findIndex(q => q.id === questionId)
      if (idx === -1) return i
      const newQuestions = [...i.questions]
      const swap = idx + delta
      if (swap < 0 || swap >= newQuestions.length) return i
      const tmp = newQuestions[swap]
      newQuestions[swap] = newQuestions[idx]
      newQuestions[idx] = tmp
      return { ...i, questions: newQuestions }
    }))
  }

  function saveTemplate(ins) {
    const name = window.prompt('Template name:', ins.title)
    if (!name) return
    const tpl = { name, questions: ins.questions.map(q=>({ text:q.text,type:q.type })) }
    const updated = [...templates.filter(t=>t.name!==name), tpl]
    setTemplates(updated)
    try{ writeScopedJson('sved_inspection_templates', updated) }catch(e){}
    alert('Template saved: ' + name)
  }

  function completeInspection(inspectionId) {
    setInspections(inspections.map(i =>
      i.id === inspectionId ? { ...i, status: 'completed' } : i
    ))
  }

  function deleteInspection(id) {
    if (window.confirm('Delete this inspection?')) {
      setInspections(inspections.filter(i => i.id !== id))
      setSelectedInspection(null)
    }
  }

  const completionPercentage = selectedInspection
    ? Math.round((selectedInspection.questions.filter(q => q.answer !== null).length / selectedInspection.questions.length) * 100)
    : 0

  return (
    <div className="inspections" style={{ padding: '16px', maxWidth: '1400px', margin: '0 auto' }}>
      <h2>📋 Inspections & Quality Control</h2>

      <div style={{ marginBottom: '16px', display: 'flex', gap: '12px' }}>
        <button
          className="primary"
          onClick={() => setCreatingNew(!creatingNew)}
        >
          {creatingNew ? 'Cancel' : '+ New Inspection'}
        </button>
        <div style={{ fontSize: '13px', color: '#666', alignSelf: 'center' }}>
          Total: {inspections.length} | Completed: {inspections.filter(i => i.status === 'completed').length}
        </div>
      </div>

      {creatingNew && (
        <div className="modal">
          <div className="modal-content" style={{ maxWidth: '400px' }}>
            <h3>Create New Inspection</h3>
            <form onSubmit={createInspection} style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '16px' }}>
              <input
                name="title"
                placeholder="Inspection title (e.g., Site Check)"
                required
              />
              <input
                name="orderId"
                placeholder="Order ID (optional)"
              />
              <select name="template" style={{padding:'6px',border:'1px solid #ccc',borderRadius:'4px'}}>
                <option value="">-- No template --</option>
                {templates.map(t=>(<option key={t.name} value={t.name}>{t.name}</option>))}
              </select>
              <button type="submit">Create Inspection</button>
            </form>
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: selectedInspection ? '300px 1fr' : '1fr', gap: '16px' }}>
        {/* List */}
        <div style={{
          backgroundColor: '#fff',
          border: '1px solid #ddd',
          borderRadius: '8px',
          padding: '12px',
          maxHeight: '70vh',
          overflowY: 'auto'
        }}>
          <h3>Inspections</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {inspections.map(inspection => (
              <div
                key={inspection.id}
                onClick={() => setSelectedInspection(inspection)}
                style={{
                  padding: '12px',
                  backgroundColor: selectedInspection?.id === inspection.id ? '#e3f2fd' : '#f5f5f5',
                  border: '1px solid ' + (selectedInspection?.id === inspection.id ? '#2196F3' : '#ddd'),
                  borderRadius: '6px',
                  cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
              >
                <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>{inspection.title}</div>
                <div style={{ fontSize: '11px', color: '#666', marginBottom: '6px' }}>
                  📅 {inspection.date}
                </div>
                <div style={{
                  fontSize: '12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}>
                  <span style={{
                    padding: '3px 6px',
                    backgroundColor: inspection.status === 'completed' ? '#c8e6c9' : '#fff9c4',
                    borderRadius: '3px'
                  }}>
                    {inspection.status === 'completed' ? '✓ Done' : '○ In Progress'}
                  </span>
                  <span>{inspection.questions.filter(q => q.answer !== null).length}/{inspection.questions.length}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Details */}
        {selectedInspection && (
          <div style={{
            backgroundColor: '#fff',
            border: '1px solid #ddd',
            borderRadius: '8px',
            padding: '16px',
            maxHeight: '70vh',
            overflowY: 'auto'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h3>{selectedInspection.title}</h3>
                <div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>
                  {selectedInspection.date} | Order: {selectedInspection.orderId || 'N/A'}
                </div>
              </div>
              <button
                onClick={() => deleteInspection(selectedInspection.id)}
                style={{ color: 'red', padding: '6px 12px' }}
              >
                Delete
              </button>
            </div>

            {/* Progress Bar */}
            <div style={{ marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', fontSize: '12px' }}>
                <span>Completion</span>
                <span>{completionPercentage}%</span>
              </div>
              <div style={{
                width: '100%',
                height: '20px',
                backgroundColor: '#e0e0e0',
                borderRadius: '10px',
                overflow: 'hidden'
              }}>
                <div style={{
                  width: `${completionPercentage}%`,
                  height: '100%',
                  backgroundColor: completionPercentage === 100 ? '#4CAF50' : '#2196F3',
                  transition: 'width 0.3s'
                }}></div>
              </div>
            </div>

            {/* Questions */}
            <div style={{ marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h4>Questions ({selectedInspection.questions.length})</h4>
                <button
                  onClick={() => addQuestion(selectedInspection.id)}
                  style={{ padding: '4px 8px', fontSize: '12px', marginRight: '8px' }}
                >
                  + Add
                </button>
                <button
                  onClick={() => saveTemplate(selectedInspection)}
                  style={{ padding: '4px 8px', fontSize: '12px' }}
                >
                  Save as template
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {selectedInspection.questions.map((question) => (
                  <div
                    key={question.id}
                    style={{
                      padding: '12px',
                      border: '1px solid #ddd',
                      borderRadius: '6px',
                      backgroundColor: '#f9f9f9'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                      <input
                        type="text"
                        value={question.text}
                        onChange={(e) => updateQuestion(selectedInspection.id, question.id, 'text', e.target.value)}
                        style={{
                          flex: 1,
                          padding: '6px',
                          marginRight: '8px',
                          border: '1px solid #ccc',
                          borderRadius: '4px'
                        }}
                      />
                      <div style={{display:'flex',gap:'4px'}}>
                        <button onClick={()=>moveQuestion(selectedInspection.id, question.id, -1)} style={{fontSize:'12px'}}>↑</button>
                        <button onClick={()=>moveQuestion(selectedInspection.id, question.id, 1)} style={{fontSize:'12px'}}>↓</button>
                        <button
                          onClick={() => deleteQuestion(selectedInspection.id, question.id)}
                          style={{ color: 'red', padding: '4px 8px', fontSize: '12px' }}
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    <div style={{ marginBottom: '8px' }}>
                      <select
                        value={question.type || 'yesno'}
                        onChange={e=>updateQuestion(selectedInspection.id, question.id, 'type', e.target.value)}
                        style={{padding:'6px',border:'1px solid #ccc',borderRadius:'4px'}}
                      >
                        <option value="yesno">Yes/No</option>
                        <option value="text">Text</option>
                        <option value="rating">Rating</option>
                      </select>
                    </div>
                    {question.type === 'yesno' && (
                      <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                        <button className="answer-btn yes" onClick={() => updateQuestion(selectedInspection.id, question.id, 'answer', 'yes')}>✓ Yes</button>
                        <button className="answer-btn no" onClick={() => updateQuestion(selectedInspection.id, question.id, 'answer', 'no')}>✗ No</button>
                        <button className="answer-btn skip" onClick={() => updateQuestion(selectedInspection.id, question.id, 'answer', null)}>?</button>
                      </div>
                    )}
                    {question.type === 'text' && (
                      <textarea
                        value={question.answer || ''}
                        onChange={e=>updateQuestion(selectedInspection.id, question.id, 'answer', e.target.value)}
                        placeholder="Enter text..."
                        style={{width:'100%',padding:'6px',border:'1px solid #ccc',borderRadius:'4px',resize:'vertical'}}
                      />
                    )}
                    {question.type === 'rating' && (
                      <div style={{display:'flex',gap:'4px',marginBottom:'8px'}}>
                        {[1,2,3,4,5].map(n=>(
                          <span key={n} onClick={()=>updateQuestion(selectedInspection.id, question.id, 'answer', n)} style={{cursor:'pointer',fontSize:'20px',color: question.answer>=n ? '#ffb400' : '#ccc'}}>★</span>
                        ))}
                      </div>
                    )}

                    {/* Photo Uploads */}
                    <div style={{ marginBottom: '8px' }}>
                      <label style={{ fontSize: '12px', display: 'block', marginBottom: '4px' }}>
                        📷 Photos (optional)
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => uploadPhotoToQuestion(selectedInspection.id, question.id, e.target.files[0])}
                        style={{ fontSize: '11px' }}
                      />
                      <div style={{ display:'flex', gap:'8px', flexWrap:'wrap', marginTop:'8px' }}>
                        {(question.photos || []).map((p,idx)=>(
                          <div key={idx} style={{ position:'relative' }}>
                            <img
                              src={p}
                              alt="Evidence"
                              style={{ width:'60px', height:'60px', objectFit:'cover', borderRadius:'4px', border:'1px solid #ddd' }}
                            />
                            <button
                              onClick={()=>{
                                const newPhotos = question.photos.filter((_,i)=>i!==idx)
                                updateQuestion(selectedInspection.id, question.id, 'photos', newPhotos)
                              }}
                              style={{ position:'absolute', top:0, right:0, background:'rgba(0,0,0,0.6)', color:'#fff', border:'none', borderRadius:'50%', width:'16px', height:'16px', fontSize:'10px', lineHeight:'14px', cursor:'pointer' }}
                            >×</button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Notes */}
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', marginBottom: '8px', fontWeight: 'bold' }}>📝 Inspection Notes</label>
              <textarea
                value={selectedInspection.notes}
                onChange={(e) => updateInspectionNotes(selectedInspection.id, e.target.value)}
                placeholder="Add any additional notes..."
                style={{
                  width: '100%',
                  height: '100px',
                  padding: '8px',
                  border: '1px solid #ccc',
                  borderRadius: '4px',
                  fontFamily: 'inherit'
                }}
              />
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', gap: '8px' }}>
              {selectedInspection.status !== 'completed' && (
                <button
                  className="primary"
                  onClick={() => completeInspection(selectedInspection.id)}
                  disabled={completionPercentage < 100}
                  style={{
                    opacity: completionPercentage < 100 ? 0.5 : 1,
                    cursor: completionPercentage < 100 ? 'not-allowed' : 'pointer'
                  }}
                >
                  ✓ Mark Complete
                </button>
              )}
              <button
                onClick={() => generateReport(selectedInspection)}
                className="secondary"
              >
                📄 Generate Report
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function generateReport(inspection) {
  const report = `
INSPECTION REPORT
================
Title: ${inspection.title}
Date: ${inspection.date}
Order: ${inspection.orderId || 'N/A'}
Status: ${inspection.status}

ANSWERS:
${inspection.questions.map((q, i) => {
    const answer = q.answer ? (q.answer === 'yes' ? '✓ YES' : '✗ NO') : '? SKIPPED'
    return `${i + 1}. ${q.text}\n   Answer: ${answer}`
  }).join('\n')}

COMPLETION: ${inspection.questions.filter(q => q.answer !== null).length}/${inspection.questions.length}

NOTES:
${inspection.notes || '(none)'}
`

  const blob = new Blob([report], { type: 'text/plain' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `inspection-${inspection.id}.txt`
  a.click()
}
