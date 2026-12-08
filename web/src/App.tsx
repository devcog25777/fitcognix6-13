import { useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { Toaster } from './components/ui'
import { useStore } from './lib/store'
import Dashboard from './pages/Dashboard'
import Onboarding from './pages/Onboarding'
import Workouts from './pages/Workouts'
import Nutrition from './pages/Nutrition'
import Progress from './pages/Progress'
import Insights from './pages/Insights'
import Library from './pages/Library'
import Classes from './pages/Classes'
import Membership from './pages/Membership'
import Community from './pages/Community'
import Coach from './pages/Coach'
import FormCheck from './pages/FormCheck'
import LiveClass from './pages/LiveClass'
import Trainer from './pages/Trainer'
import Admin from './pages/Admin'
import Branches from './pages/Branches'
import Settings from './pages/Settings'
import AIProviders from './pages/AIProviders'
import Messages from './pages/Messages'
import Inbox from './pages/Inbox'
import Notify from './pages/Notify'
import Dietitian from './pages/Dietitian'
import { PrivacyPolicy, Terms } from './pages/Legal'

export default function App() {
  const theme = useStore((s) => s.theme)
  const lang = useStore((s) => s.lang)
  const onboarded = useStore((s) => s.profile.onboarded)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.lang = lang
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0B0B0C' : '#F3F2ED')
  }, [theme, lang])

  return (
    <>
      <Routes>
        <Route path="/welcome" element={<Onboarding />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<Terms />} />
        <Route
          path="*"
          element={
            !onboarded ? <Navigate to="/welcome" replace /> : (
              <Layout>
                <Routes>
                  <Route path="/" element={<Dashboard />} />
                  <Route path="/train/*" element={<Workouts />} />
                  <Route path="/nutrition" element={<Nutrition />} />
                  <Route path="/progress" element={<Progress />} />
                  <Route path="/insights" element={<Insights />} />
                  <Route path="/classes" element={<Classes />} />
                  <Route path="/membership" element={<Membership />} />
                  <Route path="/community" element={<Community />} />
                  <Route path="/coach" element={<Coach />} />
                  <Route path="/form-check" element={<FormCheck />} />
                  <Route path="/live/:id" element={<LiveClass />} />
                  <Route path="/trainer" element={<Trainer />} />
                  <Route path="/library" element={<Library />} />
                  <Route path="/admin" element={<Admin />} />
                  <Route path="/branches" element={<Branches />} />
                  <Route path="/messages" element={<Messages />} />
                  <Route path="/notifications" element={<Inbox />} />
                  <Route path="/notify" element={<Notify />} />
                  <Route path="/dietitian" element={<Dietitian />} />
                  <Route path="/settings" element={<Settings />} />
                  <Route path="/settings/ai" element={<AIProviders />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Layout>
            )
          }
        />
      </Routes>
      <Toaster />
    </>
  )
}
