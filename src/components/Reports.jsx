import React, { useState } from 'react'

export default function Reports() {
  const [reportType, setReportType] = useState('sales')
  const [dateRange, setDateRange] = useState('month')

  const reportData = {
    sales: [
      { period: 'Week 1', value: 2800, orders: 8 },
      { period: 'Week 2', value: 3100, orders: 9 },
      { period: 'Week 3', value: 2900, orders: 7 },
      { period: 'Week 4', value: 3650, orders: 11 }
    ],
    orders: [
      { status: 'Completed', count: 34, percentage: 45 },
      { status: 'In Progress', count: 28, percentage: 37 },
      { status: 'Delayed', count: 10, percentage: 13 },
      { status: 'Pending', count: 4, percentage: 5 }
    ],
    clients: [
      { name: 'Anders Bergström', orders: 5, revenue: 2400 },
      { name: 'Maria Svensson', orders: 4, revenue: 1800 },
      { name: 'Johan Karlsson', orders: 3, revenue: 1200 },
      { name: 'Sara Lindström', orders: 6, revenue: 2800 }
    ]
  }

  return (
    <div className="reports">
      <h2>Reports & Analytics</h2>
      
      <div className="report-controls">
        <select value={reportType} onChange={e => setReportType(e.target.value)}>
          <option value="sales">Sales Report</option>
          <option value="orders">Orders Status</option>
          <option value="clients">Top Clients</option>
        </select>
        
        <select value={dateRange} onChange={e => setDateRange(e.target.value)}>
          <option value="week">This Week</option>
          <option value="month">This Month</option>
          <option value="quarter">This Quarter</option>
          <option value="year">This Year</option>
        </select>
        
        <button className="secondary">Export PDF</button>
        <button className="secondary">Export Excel</button>
      </div>

      <div className="reports-content">
        {reportType === 'sales' && (
          <div>
            <h3>Sales Report ({dateRange})</h3>
            <table className="report-table">
              <thead>
                <tr>
                  <th>Period</th>
                  <th>Revenue</th>
                  <th>Orders</th>
                  <th>Avg Order Value</th>
                </tr>
              </thead>
              <tbody>
                {reportData.sales.map((row, idx) => (
                  <tr key={idx}>
                    <td>{row.period}</td>
                    <td>${row.value}</td>
                    <td>{row.orders}</td>
                    <td>${(row.value / row.orders).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{marginTop: 20}}>
              <strong>Total: $12,450</strong> | Average: $3,112.50
            </div>
          </div>
        )}

        {reportType === 'orders' && (
          <div>
            <h3>Order Status Distribution</h3>
            <table className="report-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Count</th>
                  <th>Percentage</th>
                  <th>Visualization</th>
                </tr>
              </thead>
              <tbody>
                {reportData.orders.map((row, idx) => (
                  <tr key={idx}>
                    <td>{row.status}</td>
                    <td>{row.count}</td>
                    <td>{row.percentage}%</td>
                    <td>
                      <div style={{
                        width: `${row.percentage * 3}px`,
                        height: '20px',
                        backgroundColor: row.status === 'Completed' ? '#4CAF50' : row.status === 'In Progress' ? '#2196F3' : row.status === 'Delayed' ? '#ff9800' : '#ccc',
                        borderRadius: '4px'
                      }}></div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportType === 'clients' && (
          <div>
            <h3>Top Clients This Period</h3>
            <table className="report-table">
              <thead>
                <tr>
                  <th>Client Name</th>
                  <th>Orders</th>
                  <th>Revenue</th>
                  <th>Avg Order$</th>
                </tr>
              </thead>
              <tbody>
                {reportData.clients.map((row, idx) => (
                  <tr key={idx}>
                    <td>{row.name}</td>
                    <td>{row.orders}</td>
                    <td>${row.revenue}</td>
                    <td>${(row.revenue / row.orders).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
