import { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import LoadingSpinner from './components/LoadingSpinner';

import Login from './pages/auth/Login';
import Register from './pages/auth/Register';

import Home from './pages/customer/Home';
import ProductDetail from './pages/customer/ProductDetail';
import Cart from './pages/customer/Cart';
import Checkout from './pages/customer/Checkout';
import MyOrders from './pages/customer/MyOrders';
import Profile from './pages/customer/Profile';

import VendorDashboard from './pages/vendor/VendorDashboard';
import SubmitProduct from './pages/vendor/SubmitProduct';
import MySubmissions from './pages/vendor/MySubmissions';
import VendorStock from './pages/vendor/VendorStock';

import HostMarketDashboard from './pages/host-market/HostMarketDashboard';
import ReviewSubmissions from './pages/host-market/ReviewSubmissions';
import ManageInventory from './pages/host-market/ManageInventory';
import HostMarketOrders from './pages/host-market/HostMarketOrders';

import AdminDashboard from './pages/admin/AdminDashboard';
import ManageUsers from './pages/admin/ManageUsers';
import ManageVendors from './pages/admin/ManageVendors';
import ManageHostMarkets from './pages/admin/ManageHostMarkets';
import Reports from './pages/admin/Reports';
import BusinessModel from './pages/admin/BusinessModel';

function ProtectedRoute({ children, allowedRoles }) {
  const { currentUser, userProfile } = useAuth();
  if (!currentUser) return <Navigate to="/login" replace />;
  if (!userProfile) return <LoadingSpinner fullPage />;
  if (allowedRoles && !allowedRoles.includes(userProfile.role)) {
    const redirectMap = {
      customer:   '/home',
      vendor:     '/vendor',
      host_market: '/host-market',
      admin:      '/admin',
    };
    return <Navigate to={redirectMap[userProfile.role] || '/login'} replace />;
  }
  return children;
}

// A new page starts at the top (the router keeps the old scroll position otherwise).
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

function RoleRedirect() {
  const { currentUser, userProfile } = useAuth();
  if (!currentUser) return <Navigate to="/login" replace />;
  if (!userProfile) return <LoadingSpinner fullPage />;
  if (userProfile.role === 'vendor')       return <Navigate to="/vendor" replace />;
  if (userProfile.role === 'host_market')  return <Navigate to="/host-market" replace />;
  if (userProfile.role === 'admin')        return <Navigate to="/admin" replace />;
  return <Navigate to="/home" replace />;
}

export default function App() {
  return (
    <>
    <ScrollToTop />
    <Routes>
      <Route path="/" element={<RoleRedirect />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      {/* Customer */}
      <Route path="/home" element={<ProtectedRoute allowedRoles={['customer']}><Home /></ProtectedRoute>} />
      <Route path="/product/:id" element={<ProtectedRoute allowedRoles={['customer']}><ProductDetail /></ProtectedRoute>} />
      <Route path="/cart" element={<ProtectedRoute allowedRoles={['customer']}><Cart /></ProtectedRoute>} />
      <Route path="/checkout" element={<ProtectedRoute allowedRoles={['customer']}><Checkout /></ProtectedRoute>} />
      <Route path="/orders" element={<ProtectedRoute allowedRoles={['customer']}><MyOrders /></ProtectedRoute>} />
      <Route path="/profile" element={<ProtectedRoute allowedRoles={['customer']}><Profile /></ProtectedRoute>} />

      {/* Vendor */}
      <Route path="/vendor" element={<ProtectedRoute allowedRoles={['vendor']}><VendorDashboard /></ProtectedRoute>} />
      <Route path="/vendor/submit" element={<ProtectedRoute allowedRoles={['vendor']}><SubmitProduct /></ProtectedRoute>} />
      <Route path="/vendor/submissions" element={<ProtectedRoute allowedRoles={['vendor']}><MySubmissions /></ProtectedRoute>} />
      <Route path="/vendor/stock" element={<ProtectedRoute allowedRoles={['vendor']}><VendorStock /></ProtectedRoute>} />

      {/* Host Market */}
      <Route path="/host-market" element={<ProtectedRoute allowedRoles={['host_market']}><HostMarketDashboard /></ProtectedRoute>} />
      <Route path="/host-market/submissions" element={<ProtectedRoute allowedRoles={['host_market']}><ReviewSubmissions /></ProtectedRoute>} />
      <Route path="/host-market/inventory" element={<ProtectedRoute allowedRoles={['host_market']}><ManageInventory /></ProtectedRoute>} />
      <Route path="/host-market/orders" element={<ProtectedRoute allowedRoles={['host_market']}><HostMarketOrders /></ProtectedRoute>} />

      {/* Admin */}
      <Route path="/admin" element={<ProtectedRoute allowedRoles={['admin']}><AdminDashboard /></ProtectedRoute>} />
      <Route path="/admin/users" element={<ProtectedRoute allowedRoles={['admin']}><ManageUsers /></ProtectedRoute>} />
      <Route path="/admin/vendors" element={<ProtectedRoute allowedRoles={['admin']}><ManageVendors /></ProtectedRoute>} />
      <Route path="/admin/host-markets" element={<ProtectedRoute allowedRoles={['admin']}><ManageHostMarkets /></ProtectedRoute>} />
      <Route path="/admin/reports" element={<ProtectedRoute allowedRoles={['admin']}><Reports /></ProtectedRoute>} />
      <Route path="/admin/business" element={<ProtectedRoute allowedRoles={['admin']}><BusinessModel /></ProtectedRoute>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
