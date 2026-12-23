import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './components/layout'
import { Desk } from './pages/desk'
import { ReviewOrder } from './pages/review-order'
import { ConfirmedOrder } from './pages/confirmed-order'

export default function App() {
  return <BrowserRouter><Routes><Route element={<Layout />}>
    <Route index element={<Navigate to="/orders" replace />} />
    <Route path="orders" element={<Desk />} />
    <Route path="orders/new" element={<Navigate to="/orders" replace />} />
    <Route path="orders/:orderId/review" element={<ReviewOrder />} />
    <Route path="orders/:orderId/confirmed" element={<ConfirmedOrder />} />
    <Route path="*" element={<><h1>Page not found</h1><p><Link to="/orders">Go to your orders</Link></p></>} />
  </Route></Routes></BrowserRouter>
}
