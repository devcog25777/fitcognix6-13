import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, FileWarning } from 'lucide-react'

const UPDATED = '9 December 2026'
const CONTACT = 'privacy@fitcognix.in'

function Page({ title, children }: { title: string; children: ReactNode }) {
  const nav = useNavigate()
  return (
    <div className="legal">
      <button className="btn ghost sm" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/'))}><ArrowLeft /> Back</button>
      <div className="eyebrow mt">FitCognix · Hubballi–Dharwad</div>
      <h1 className="h1" style={{ margin: '6px 0 4px' }}>{title}</h1>
      <div className="small faint">Last updated {UPDATED}</div>
      <div className="note warn mt"><FileWarning /><div><b>Draft for legal review.</b> This plain-language draft is written to follow India’s Digital Personal Data Protection Act, 2023 (DPDP Act) and the rules made under it. It is not final and is not legal advice; a qualified lawyer must review it before FitCognix relies on it.</div></div>
      {children}
    </div>
  )
}

export function PrivacyPolicy() {
  return (
    <Page title="Privacy Policy">
      <h2>Who we are</h2>
      <p>FitCognix runs fitness studios in Hubballi and Dharwad, Karnataka, and the FitCognix app and website. For the DPDP Act we are the <b>Data Fiduciary</b>: we decide why and how your personal data is used. Franchise branches act under this policy.</p>

      <h2>What we collect</h2>
      <ul>
        <li><b>Account:</b> name, phone number, email (optional), branch, membership and payments.</li>
        <li><b>Health and fitness:</b> health questionnaire answers, height, weight, body measurements, body-composition scans, workouts, food logs, water, readiness check-ins and — only if you switch it on — steps, sleep and heart rate from your phone or watch.</li>
        <li><b>Photos:</b> progress photos you choose to add. They stay private to you and your trainer unless you consent to share them in a success story.</li>
        <li><b>Messages:</b> chats with your trainer, dietitian and the AI coach.</li>
        <li><b>Device:</b> a push-notification token and basic logs needed to keep the service secure.</li>
      </ul>

      <h2>Why we use it</h2>
      <ul>
        <li>To run your membership: bookings, check-in, payments, GST invoices and reminders.</li>
        <li>To coach you: programmes, diet plans, progress tracking and safety checks.</li>
        <li>For AI features, only if you allow <b>AI processing</b>: the text you send and the minimum context needed are sent to the AI provider the studio has switched on. AI never diagnoses conditions or recommends medicines, and every AI plan is reviewed by a trainer before you follow it.</li>
        <li>For offers and studio news, only if you allow <b>marketing</b>. Service messages (bookings, renewals, safety) are sent regardless.</li>
      </ul>
      <p>We rely on your <b>consent</b> for health data, photos, AI processing and marketing, and on legitimate uses permitted by the Act (such as keeping payment records required by tax law) for the rest. We do not sell your data.</p>

      <h2>Your consent and choices</h2>
      <p>You can give or withdraw each consent at any time in <b>Settings → Privacy centre</b>. Withdrawing is as easy as giving it. When you withdraw health-data consent, device data is deleted; when you withdraw photo consent, published story photos are taken down.</p>

      <h2>Children</h2>
      <p>Members under 18 need verifiable consent from a parent or legal guardian, recorded during sign-up. We do not track children’s behaviour for advertising or send them targeted offers. For under-18 members, AI diet plans are switched off — diet plans come only from a trainer or our dietitian.</p>

      <h2>Who we share it with</h2>
      <ul>
        <li>Your trainer, dietitian and branch staff, only as needed to look after you.</li>
        <li>Service providers who process data for us under contract: payment gateway (Razorpay), SMS and WhatsApp messaging, push notifications (Firebase Cloud Messaging), cloud hosting and the AI providers you allow.</li>
        <li>Authorities, when the law requires it.</li>
      </ul>
      <p>Some providers may process data outside India; we only use countries not restricted by the Government of India under the Act.</p>

      <h2>How long we keep it</h2>
      <p>We keep your data while your membership is active and for up to 12 months after it ends so you can come back without losing progress, then delete it. Invoices and payment records are kept for 8 years as required by GST law.</p>

      <h2>Your rights</h2>
      <ul>
        <li><b>Access:</b> download a copy of your data from Settings → Privacy centre.</li>
        <li><b>Correction and erasure:</b> edit your profile, or delete your account from the Privacy centre. We erase or anonymise your data within 30 days, except records the law makes us keep.</li>
        <li><b>Grievance redressal:</b> write to our Grievance Officer at <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. We reply within 7 days and resolve within 30. If you are not satisfied you can complain to the Data Protection Board of India.</li>
        <li><b>Nominate:</b> you may nominate someone to exercise these rights if you are unable to.</li>
      </ul>

      <h2>Security and breaches</h2>
      <p>Data is encrypted in transit, photos are stored privately with time-limited links, and staff access is limited by role and branch. If a breach affects you, we will tell you and the Data Protection Board as the Act requires.</p>

      <h2>Changes</h2>
      <p>We will tell you in the app before material changes take effect.</p>
    </Page>
  )
}

export function Terms() {
  return (
    <Page title="Terms of Use">
      <h2>The service</h2>
      <p>These terms cover your FitCognix membership and the FitCognix app and website. By joining or using the app you agree to them and to our Privacy Policy.</p>

      <h2>Health and safety</h2>
      <ul>
        <li>Answer the health questionnaire honestly. If it suggests seeing a doctor, please do so before training hard.</li>
        <li>Coaching, AI suggestions and diet plans are general fitness guidance, <b>not medical advice</b>. They do not diagnose, treat or prescribe. Stop and seek medical help if you feel chest pain, dizziness, faintness or unusual breathlessness.</li>
        <li>AI-written plans are marked “Reviewed by trainer: pending” until a trainer approves them.</li>
        <li>Members under 18 train only with a parent’s or guardian’s consent and under a coach’s supervision.</li>
      </ul>

      <h2>Membership and payments</h2>
      <ul>
        <li>Prices include GST and are shown before you pay. You get a GST invoice for every payment.</li>
        <li>Memberships can be frozen or moved to another branch under the plan’s rules shown in the app. Fees are not refundable except where the law or a written offer says otherwise.</li>
        <li>Discount codes and referral rewards follow the conditions shown with them.</li>
      </ul>

      <h2>Community conduct</h2>
      <ul>
        <li>Be respectful in messages, group activities and stories. No harassment, hate, spam or sharing other people’s photos without permission.</li>
        <li>Group activities outside the studio (runs, treks, rides) are voluntary; follow the host’s instructions and your own limits.</li>
        <li>Success stories are published only with your consent and a trainer’s approval, and you can withdraw them any time.</li>
      </ul>

      <h2>Your account</h2>
      <p>Keep your phone and login secure. You can delete your account any time from Settings → Privacy centre. We may suspend accounts that break these terms or the studio rules.</p>

      <h2>Liability</h2>
      <p>We take reasonable care to keep the studios and the app safe and accurate. Nothing in these terms limits liability that cannot be limited under Indian law.</p>

      <h2>Law and disputes</h2>
      <p>These terms are governed by the laws of India. Courts in Hubballi–Dharwad, Karnataka have jurisdiction. Questions: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
    </Page>
  )
}
