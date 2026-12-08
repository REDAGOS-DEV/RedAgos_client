import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import {
  DRIVE_TABS,
  blankDriveForm,
  driveActions,
  driveFormFrom,
  drivePayload,
  driveStatusLabel,
  drivesFor,
  driveTab,
  movesBookings,
  registrationClosed,
  savedDriveFor,
  type Drive,
} from '~/utils/drives'

/**
 * Donation Drives (drive pre-registration): no booking limit and no estimate,
 * one live pre-registered count (project owner, 2026-11-12), drafts and
 * publishing, closing registration, editing and cancelling, all wired to the
 * server.
 */

const root = fileURLToPath(new URL('..', import.meta.url))
const source = (relative: string) => readFileSync(path.join(root, relative), 'utf8')

function drive(overrides: Partial<Drive> = {}): Drive {
  return {
    id: 1,
    name: 'UM Matina Bloodletting Drive',
    location: 'University of Mindanao',
    event_date: '2026-11-20',
    start_time: '08:00:00',
    end_time: '12:00:00',
    registered_count: 0,
    pre_registered_count: 0,
    status: 'Upcoming',
    published_at: '2026-11-01T08:00:00+08:00',
    registration_open: true,
    registration_closed_at: null,
    cancelled_at: null,
    cancellation_reason: null,
    ...overrides,
  }
}

describe('drive tabs', () => {
  it('has a Cancelled tab beside Upcoming, Completed and All', () => {
    expect(DRIVE_TABS.map((t) => t.value)).toEqual(['upcoming', 'completed', 'cancelled', 'all'])
  })

  it('files drafts with the upcoming drives and keeps cancelled ones apart', () => {
    expect(driveTab({ status: 'Draft' })).toBe('upcoming')
    expect(driveTab({ status: 'Open' })).toBe('upcoming')
    expect(driveTab({ status: 'Completed' })).toBe('completed')
    expect(driveTab({ status: 'Cancelled' })).toBe('cancelled')
  })

  it('lists upcoming drives soonest first and the rest most recent first', () => {
    const list = [
      drive({ id: 1, event_date: '2026-11-20' }),
      drive({ id: 2, event_date: '2026-11-10', status: 'Draft' }),
      drive({ id: 3, event_date: '2026-10-01', status: 'Completed' }),
      drive({ id: 4, event_date: '2026-10-05', status: 'Completed' }),
      drive({ id: 5, event_date: '2026-11-15', status: 'Cancelled' }),
    ]
    expect(drivesFor(list, 'upcoming').map((d) => d.id)).toEqual([2, 1])
    expect(drivesFor(list, 'completed').map((d) => d.id)).toEqual([4, 3])
    expect(drivesFor(list, 'cancelled').map((d) => d.id)).toEqual([5])
    expect(drivesFor(list, 'all').map((d) => d.id)).toEqual([1, 5, 2, 4, 3])
  })

  it('says Today for a drive held today', () => {
    expect(driveStatusLabel({ status: 'Open' })).toBe('Today')
    expect(driveStatusLabel({ status: 'Draft' })).toBe('Draft')
  })
})

describe('drive row actions', () => {
  it('offers a draft Publish, Edit and Cancel, and no registration switch', () => {
    expect(driveActions(drive({ status: 'Draft', published_at: null }))).toMatchObject({
      publish: true, edit: true, cancel: true, closeRegistration: false, reopenRegistration: false,
    })
  })

  it('offers a published drive the registration switch that applies', () => {
    expect(driveActions(drive())).toMatchObject({ publish: false, closeRegistration: true, reopenRegistration: false })
    expect(driveActions(drive({ registration_closed_at: '2026-11-02T09:00:00+08:00', registration_open: false })))
      .toMatchObject({ closeRegistration: false, reopenRegistration: true })
  })

  it('offers a held or cancelled drive nothing', () => {
    for (const status of ['Completed', 'Cancelled']) {
      expect(driveActions(drive({ status }))).toMatchObject({
        publish: false, edit: false, cancel: false, closeRegistration: false, reopenRegistration: false,
      })
    }
  })

  it('warns only when an edit moves a drive someone is booked for', () => {
    const form = { event_date: '2026-11-20', start_time: '08:00', end_time: '12:00' }
    // Nobody booked: nothing to move.
    expect(movesBookings(drive({ registered_count: 0 }), { ...form, event_date: '2026-11-27' })).toBe(false)
    // Booked, same day and hours (the server's '08:00:00' is '08:00').
    expect(movesBookings(drive({ registered_count: 3 }), form)).toBe(false)
    expect(movesBookings(drive({ registered_count: 3 }), { ...form, event_date: '2026-11-27' })).toBe(true)
    expect(movesBookings(drive({ registered_count: 3 }), { ...form, end_time: '15:00' })).toBe(true)
    expect(movesBookings(null, form)).toBe(false)
  })

  it('shows Registration closed only on a published drive still to come', () => {
    const closedAt = '2026-11-02T09:00:00+08:00'
    expect(registrationClosed(drive({ registration_closed_at: closedAt }))).toBe(true)
    expect(registrationClosed(drive({ registration_closed_at: closedAt, status: 'Completed' }))).toBe(false)
    expect(registrationClosed(drive({ registration_closed_at: null }))).toBe(false)
  })
})

describe('the drive form', () => {
  it('has no capacity or estimate, and publishes on save', () => {
    expect(blankDriveForm()).not.toHaveProperty('max_capacity')
    expect(blankDriveForm()).not.toHaveProperty('expected_participants')
    expect(blankDriveForm()).toMatchObject({ publish: true })
  })

  it('sends the drive details and nothing about places', () => {
    const form = { ...blankDriveForm(), name: ' Drive ', location: ' Gym ', event_date: '2026-11-20' }
    expect(drivePayload(form, true)).toEqual({
      name: 'Drive',
      location: 'Gym',
      event_date: '2026-11-20',
      start_time: '08:00',
      end_time: '16:00',
      assigned_staff: null,
      announcement: null,
      publish: true,
    })
  })

  it('sends publish only with a new drive', () => {
    expect(drivePayload({ ...blankDriveForm(), publish: false }, true)).toHaveProperty('publish', false)
    expect(drivePayload(blankDriveForm(), false)).not.toHaveProperty('publish')
  })

  it('fills the form from a drive, times as HH:MM', () => {
    expect(driveFormFrom(drive())).toMatchObject({ start_time: '08:00', end_time: '12:00' })
  })
})

describe('a save whose reply said it failed', () => {
  // Reported 2026-12-08: two past drives on screen (All 2, Upcoming 0), the
  // save's reply never came, the retry was refused as a duplicate.
  const listedBefore = new Set([1, 2])
  const form = { event_date: '2026-12-20', location: 'SM Lanang Premier, Davao City' }
  const reloaded = [
    drive({ id: 1, event_date: '2026-10-18', status: 'Completed' }),
    drive({ id: 2, event_date: '2026-11-22', status: 'Completed' }),
    drive({ id: 3, event_date: '2026-12-20', location: '  sm lanang premier,  Davao City ', status: 'Upcoming' }),
  ]

  it('finds the drive the server saved in the list read afterwards', () => {
    expect(savedDriveFor(reloaded, listedBefore, form)?.id).toBe(3)
  })

  it('then lists it under All and Upcoming, and on its day in December', () => {
    expect(drivesFor(reloaded, 'all')).toHaveLength(3)
    expect(drivesFor(reloaded, 'upcoming').map((d) => d.id)).toEqual([3])
    expect(reloaded.filter((d) => d.event_date.slice(0, 10) === '2026-12-20').map((d) => d.id)).toEqual([3])
  })

  it('takes a drive already on screen for a true duplicate, and passes over others', () => {
    expect(savedDriveFor(reloaded, new Set([1, 2, 3]), form)).toBeNull()
    expect(savedDriveFor([drive({ id: 4, event_date: '2026-12-20', location: form.location, status: 'Cancelled' })], listedBefore, form)).toBeNull()
    expect(savedDriveFor([drive({ id: 5, event_date: '2026-12-21', location: form.location })], listedBefore, form)).toBeNull()
    expect(savedDriveFor([drive({ id: 6, event_date: '2026-12-20', location: 'Abreeza Mall' })], listedBefore, form)).toBeNull()
  })

  it('reads the list again after any failed save, not only one with no reply', () => {
    const page = source('app/pages/blood-center/drives.vue')
    const failed = page.slice(page.indexOf('async function handleCreateDrive'), page.indexOf('// Cancel dialog'))
    expect(failed).toMatch(/catch \(err\) \{[^}]*?await loadDrives\(\)\s*\n\s*if \(!editingDrive\.value && savedDriveFor\(drives\.value, listedBefore, driveForm\)\)/)
    expect(failed).not.toContain('err?.status')
  })
})

describe('the Donation Drives page', () => {
  const page = source('app/pages/blood-center/drives.vue')
  const api = source('app/api/bloodcenter/BloodCenterService.ts')

  it('is wired to the server for edit, publish, registration and cancel', () => {
    expect(page).not.toMatch(/not connected yet/i)
    for (const call of ['updateDrive', 'publishDrive', 'setDriveRegistration', 'cancelDrive']) {
      expect(page).toContain(`bloodCenterService.${call}(`)
      expect(api).toContain(`async ${call}(`)
    }
  })

  it('shows one live figure, pre-registered donors, and no capacity or estimate field', () => {
    for (const gone of ['Max donors', 'Registration capacity', 'Expected participants', 'max_capacity', 'expected_participants']) {
      expect(page).not.toContain(gone)
    }
    expect(page).toContain('Pre-registered donors')
    expect(page).toContain('drive.pre_registered_count')
  })

  it('offers a new drive as a draft or published at once, and lets a booked drive move', () => {
    expect(page).toContain('Save as draft')
    expect(page).toContain('Create and publish')
    expect(page).not.toContain('Publish to donors now')
    expect(page).not.toContain('scheduleLocked')
    expect(page).toContain('movesBookings(editingDrive, driveForm)')
  })

  it('asks in its own dialogs, with focus kept inside them', () => {
    expect(page).toContain('Publish this drive?')
    expect(page).toContain('Cancel this drive?')
    expect(page.match(/v-focus-trap/g)?.length).toBe(3)
  })
})
