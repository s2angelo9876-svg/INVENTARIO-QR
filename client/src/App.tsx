import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PublicLookupPage } from './pages/PublicLookupPage';
import { SetupPage } from './pages/SetupPage';
import { LoginPage } from './pages/LoginPage';
import { AdminItemsPage } from './pages/AdminItemsPage';
import { AdminImportPage } from './pages/AdminImportPage';
import { AdminQrPage } from './pages/AdminQrPage';
import { AdminSettingsPage } from './pages/AdminSettingsPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<PublicLookupPage />} />
        <Route path="/admin/setup" element={<SetupPage />} />
        <Route path="/admin/login" element={<LoginPage />} />
        <Route path="/admin" element={<AdminItemsPage />} />
        <Route path="/admin/items/:id" element={<AdminItemsPage />} />
        <Route path="/admin/importar" element={<AdminImportPage />} />
        <Route path="/admin/qr" element={<AdminQrPage />} />
        <Route path="/admin/ajustes" element={<AdminSettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
