import React, { useState, useMemo } from 'react'

export default function QualityControl() {
  const [filters, setFilters] = useState({
    status: 'all',
    dateFrom: '',
    dateTo: '',
    riskLevel: 'all'
  })

  // Mock data - in real app would come from Inspections component
  const qualityMetrics = useMemo(() => {
    return {
      overallScore: 94,
      completedInspections: 24,
      failedItems: 3,
      avgCompletionTime: '18 mins',
      yearlyTrend: [85, 87, 89, 91, 92, 94],
      commonIssues: [
        { issue: 'Poor soil preparation', count: 4, severity: 'medium' },
        { issue: 'Missing plants', count: 2, severity: 'high' },
        { issue: 'Improper watering', count: 3, severity: 'low' }
      ],
      teamPerformance: [
        { worker: 'Erik Svensson', completedInspections: 8, score: 95 },
        { worker: 'Lisa Bergström', completedInspections: 7, score: 92 },
        { worker: 'Inga Lindgren', completedInspections: 9, score: 96 }
      ]
    }
  }, [])

  const auditTrail = [
    { id: 1, date: '2026-03-03 14:30', action: 'Inspection completed', user: 'Erik', details: 'Site Inspection - Anders' },
    { id: 2, date: '2026-03-03 13:15', action: 'Photo uploaded', user: 'Lisa', details: 'Question: Are plants in good condition?' },
    { id: 3, date: '2026-03-02 16:45', action: 'Inspection created', user: 'Inga', details: 'Site Inspection - Maria' },
    { id: 4, date: '2026-03-02 10:20', action: 'Report generated', user: 'Erik', details: 'PDF Export - Monthly Summary' },
    { id: 5, date: '2026-03-01 15:00', action: 'Issue logged', user: 'Lisa', details: 'Poor soil preparation at site 3' }
  ]

  return (
    <div className="quality-control" style={{ padding: '16px', maxWidth: '1400px', margin: '0 auto' }}>
      <h2>🎯 Quality Control & Verification</h2>

      {/* KPI Section */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
        gap: '16px',
        marginBottom: '24px'
      }}>
        <div className="kpi-card" style={{
          backgroundColor: '#fff',
          padding: '16px',
          borderRadius: '8px',
          border: '1px solid #ddd',
          textAlign: 'center'
        }}>
          <div style={{ fontSize: '36px', fontWeight: 'bold', color: '#4CAF50' }}>
            {qualityMetrics.overallScore}%
          </div>
          <div style={{ fontSize: '12px', color: '#666', marginTop: '8px' }}>Overall Quality Score</div>
        </div>

        <div className="kpi-card" style={{
          backgroundColor: '#fff',
          padding: '16px',
          borderRadius: '8px',
          border: '1px solid #ddd',
          textAlign: 'center'
        }}>
          <div style={{ fontSize: '36px', fontWeight: 'bold', color: '#2196F3' }}>
            {qualityMetrics.completedInspections}
          </div>
          <div style={{ fontSize: '12px', color: '#666', marginTop: '8px' }}>Completed Inspections</div>
        </div>

        <div className="kpi-card" style={{
          backgroundColor: '#fff',
          padding: '16px',
          borderRadius: '8px',
          border: '1px solid #ddd',
          textAlign: 'center'
        }}>
          <div style={{ fontSize: '36px', fontWeight: 'bold', color: '#f44336' }}>
            {qualityMetrics.failedItems}
          </div>
          <div style={{ fontSize: '12px', color: '#666', marginTop: '8px' }}>Failed Items</div>
        </div>

        <div className="kpi-card" style={{
          backgroundColor: '#fff',
          padding: '16px',
          borderRadius: '8px',
          border: '1px solid #ddd',
          textAlign: 'center'
        }}>
          <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#ff9800' }}>
            {qualityMetrics.avgCompletionTime}
          </div>
          <div style={{ fontSize: '12px', color: '#666', marginTop: '8px' }}>Avg Completion</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '24px' }}>
        {/* Trend Chart */}
        <div style={{
          backgroundColor: '#fff',
          padding: '16px',
          borderRadius: '8px',
          border: '1px solid #ddd'
        }}>
          <h3>Quality Trend (Last 6 Months)</h3>
          <div style={{
            display: 'flex',
            alignItems: 'flex-end',
            height: '150px',
            gap: '8px',
            marginTop: '16px'
          }}>
            {qualityMetrics.yearlyTrend.map((score, idx) => (
              <div
                key={idx}
                style={{
                  flex: 1,
                  backgroundColor: score >= 90 ? '#4CAF50' : score >= 85 ? '#2196F3' : '#ff9800',
                  height: `${(score / 100) * 150}px`,
                  borderRadius: '4px 4px 0 0',
                  position: 'relative'
                }}
                title={`Month ${idx + 1}: ${score}%`}
              >
                <div style={{
                  position: 'absolute',
                  bottom: '-20px',
                  left: 0,
                  right: 0,
                  fontSize: '11px',
                  textAlign: 'center',
                  color: '#666'
                }}>
                  {score}%
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Common Issues */}
        <div style={{
          backgroundColor: '#fff',
          padding: '16px',
          borderRadius: '8px',
          border: '1px solid #ddd'
        }}>
          <h3>Top Issues Detected</h3>
          <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {qualityMetrics.commonIssues.map((issue, idx) => {
              const severityColor = {
                high: '#f44336',
                medium: '#ff9800',
                low: '#2196F3'
              }[issue.severity]

              return (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px',
                    backgroundColor: '#f5f5f5',
                    borderRadius: '4px',
                    borderLeft: `4px solid ${severityColor}`
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 'bold', fontSize: '13px' }}>{issue.issue}</div>
                    <div style={{ fontSize: '11px', color: '#666', marginTop: '2px' }}>
                      Severity: <span style={{ color: severityColor, fontWeight: 'bold' }}>
                        {issue.severity.toUpperCase()}
                      </span>
                    </div>
                  </div>
                  <div style={{
                    backgroundColor: severityColor,
                    color: 'white',
                    padding: '4px 8px',
                    borderRadius: '4px',
                    fontSize: '12px',
                    fontWeight: 'bold'
                  }}>
                    {issue.count}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Team Performance */}
      <div style={{
        backgroundColor: '#fff',
        padding: '16px',
        borderRadius: '8px',
        border: '1px solid #ddd',
        marginBottom: '24px'
      }}>
        <h3>Team Performance Metrics</h3>
        <table style={{
          width: '100%',
          marginTop: '12px',
          borderCollapse: 'collapse'
        }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #ddd' }}>
              <th style={{ textAlign: 'left', padding: '10px', fontWeight: 'bold' }}>Worker</th>
              <th style={{ textAlign: 'center', padding: '10px', fontWeight: 'bold' }}>Inspections</th>
              <th style={{ textAlign: 'center', padding: '10px', fontWeight: 'bold' }}>Quality Score</th>
              <th style={{ padding: '10px' }}></th>
            </tr>
          </thead>
          <tbody>
            {qualityMetrics.teamPerformance.map((perf, idx) => (
              <tr key={idx} style={{ borderBottom: '1px solid #eee' }}>
                <td style={{ padding: '12px', fontWeight: '500' }}>{perf.worker}</td>
                <td style={{ textAlign: 'center', padding: '12px' }}>{perf.completedInspections}</td>
                <td style={{ textAlign: 'center', padding: '12px' }}>
                  <span style={{
                    display: 'inline-block',
                    padding: '4px 8px',
                    backgroundColor: perf.score >= 95 ? '#c8e6c9' : '#e1f5fe',
                    borderRadius: '4px',
                    color: perf.score >= 95 ? '#2e7d32' : '#01579b',
                    fontWeight: 'bold'
                  }}>
                    {perf.score}%
                  </span>
                </td>
                <td style={{ padding: '12px', textAlign: 'right' }}>
                  <div style={{ width: '100px', height: '6px', backgroundColor: '#e0e0e0', borderRadius: '3px' }}>
                    <div style={{
                      width: `${perf.score}%`,
                      height: '100%',
                      backgroundColor: '#4CAF50',
                      borderRadius: '3px'
                    }}></div>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Audit Trail */}
      <div style={{
        backgroundColor: '#fff',
        padding: '16px',
        borderRadius: '8px',
        border: '1px solid #ddd'
      }}>
        <h3>Audit Trail</h3>
        <div style={{
          marginTop: '12px',
          maxHeight: '300px',
          overflowY: 'auto'
        }}>
          {auditTrail.map((entry, idx) => (
            <div
              key={idx}
              style={{
                padding: '12px',
                borderBottom: idx < auditTrail.length - 1 ? '1px solid #eee' : 'none',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}
            >
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 'bold', fontSize: '13px' }}>
                  {entry.action}
                </div>
                <div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>
                  {entry.details}
                </div>
              </div>
              <div style={{ textAlign: 'right', fontSize: '11px', color: '#999' }}>
                <div>{entry.date}</div>
                <div style={{ marginTop: '4px', color: '#2196F3' }}>👤 {entry.user}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
