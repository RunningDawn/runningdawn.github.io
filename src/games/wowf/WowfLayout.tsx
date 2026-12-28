import { Outlet, Routes, Route } from 'react-router'
import { ForgeLayout } from '../../components/ForgeLayout'
import { NotFound } from '../../components/NotFound'
import { BottomBar } from '../../components/BottomBar'
import { WowfSplash } from './WowfSplash'
import { WowfSidebar } from './WowfSidebar'
import { CharacterRoster } from './CharacterRoster'
import { Loot } from './Loot'
import { LootEvent } from './LootEvent'
import { LootHistory } from './LootHistory'
import { Events } from './Events'
import { EventManage } from './EventManage'
import { SrAdmin } from './SrAdmin'
import { Raids } from './Raids'
// import { RaidGuides } from './RaidGuides'
import { GuildRoster } from './GuildRoster'
import { Availability } from './Availability'
import { AvailabilityViewer } from './AvailabilityViewer'
import { Register } from './Register'
import { ReserveLink } from './ReserveLink'
import { AuditLog } from './AuditLog'
import { Notices } from './Notices'
import { WowfGate } from './WowfGate'
import { useWowfAccess } from './access'
import { WowfSettings } from './WowfSettings'

// Every page but the splash needs access: one centred sign-in / denied panel for all.
// `guests` pages also open to any logged-in account outside the guild.
function Gated({ guests = false }: { guests?: boolean }) {
  const { ok, guest } = useWowfAccess()
  if (ok || (guests && guest)) return <Outlet />
  return <div className="flex items-center justify-center min-h-[60vh]"><WowfGate guests={guests}>{null}</WowfGate></div>
}

// WoW: Forever section. Mounted at /wow-forever/*; the splash sits at the index.
export default function WowfLayout() {
  return (
    <Routes>
      <Route element={
        <ForgeLayout
          homePath="/wow-forever"
          sidebar={WowfSidebar}
          settings={WowfSettings}
          bottomBar={BottomBar}
        />
      }>
        <Route index element={<WowfSplash />} />
        {/* No login: the link from Discord carries its own key. */}
        <Route path="reserve" element={<ReserveLink />} />
        <Route element={<Gated guests />}>
          <Route path="roster" element={<CharacterRoster />} />
          <Route path="availability" element={<Availability />} />
          <Route path="register" element={<Register />} />
          <Route path="loot" element={<Loot />} />
          <Route path="loot/:eventId" element={<LootEvent />} />
        </Route>
        <Route element={<Gated />}>
          <Route path="loot-history" element={<LootHistory />} />
          {/* <Route path="guides" element={<RaidGuides />} /> */}
          <Route path="events" element={<Events />} />
          <Route path="events/:eventId" element={<EventManage />} />
          <Route path="availability-viewer" element={<AvailabilityViewer />} />
          <Route path="sr-admin" element={<SrAdmin />} />
          <Route path="raids" element={<Raids />} />
          <Route path="audit" element={<AuditLog />} />
          <Route path="notices" element={<Notices />} />
          <Route path="guild" element={<GuildRoster />} />
        </Route>
        <Route path="*" element={<NotFound backTo="/wow-forever" backLabel="Back to WoW: Forever" />} />
      </Route>
    </Routes>
  )
}
