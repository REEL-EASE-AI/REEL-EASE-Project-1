import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './AuthProvider'
import { DataProvider } from './DataProvider'
import { AssistantProvider } from '../features/ai-assistant/AssistantProvider'
import { ProtectedRoute, PublicOnlyRoute } from './ProtectedRoute'
import { AppShell } from '../components/layout/AppShell'
import { LandingPage } from '../features/landing/LandingPage'
import { LoginPage } from '../features/auth/LoginPage'
import { RegisterPage } from '../features/auth/RegisterPage'
import { ResetPasswordPage } from '../features/auth/ResetPasswordPage'
import { TermsPage } from '../features/legal/TermsPage'
import { PrivacyPage } from '../features/legal/PrivacyPage'
import { SecurityPage } from '../features/legal/SecurityPage'
import { GuidePage } from '../features/guide/GuidePage'
import { AboutPage } from '../features/about/AboutPage'
import { TeamPage } from '../features/team/TeamPage'
import { BlogPage } from '../features/blog/BlogPage'
import { BlogPostPage } from '../features/blog/BlogPostPage'
import { DashboardPage } from '../features/dashboard/DashboardPage'
import { TasksPage } from '../features/tasks/TasksPage'
import { SchedulePage } from '../features/schedule/SchedulePage'
import { ProductivityPage } from '../features/productivity/ProductivityPage'
import { OraSettingsPage } from '../features/ora/OraSettingsPage'
import { SettingsPage } from '../features/settings/SettingsPage'
import { NotFoundInApp, NotFoundPage } from '../features/notfound/NotFoundPage'
import { ScrollToTop } from './ScrollToTop'

export function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <AuthProvider>
        <DataProvider>
        <AssistantProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/security" element={<SecurityPage />} />
          <Route path="/guide" element={<GuidePage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/team" element={<TeamPage />} />
          <Route path="/blog" element={<BlogPage />} />
          <Route path="/blog/:slug" element={<BlogPostPage />} />
          {/* Where the link in the reset email lands. Not under the signed-out or signed-in guards: the link may sign the person in for a moment. */}
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route element={<PublicOnlyRoute />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
          </Route>
          <Route element={<ProtectedRoute />}>
            <Route path="/app" element={<AppShell />}>
              <Route index element={<DashboardPage />} />
              <Route path="tasks" element={<TasksPage />} />
              <Route path="tasks/:listId" element={<TasksPage />} />
              <Route path="schedule" element={<SchedulePage />} />
              <Route path="assistant" element={<Navigate to="/app" replace />} />
              <Route path="productivity" element={<ProductivityPage />} />
              <Route path="profile" element={<Navigate to="/app/settings" replace />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="settings/ora/:section?" element={<OraSettingsPage />} />
              <Route path="*" element={<NotFoundInApp />} />
            </Route>
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        </AssistantProvider>
        </DataProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
