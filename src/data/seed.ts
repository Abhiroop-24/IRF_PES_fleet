import { nearestNode } from '../map/network';
import { reducer } from '../sim/state';
import type { Account, Driver, Paramedic, Patient, Settings, State, Vehicle } from '../types';
import { placeById } from './places';

// People are named by role. Phone numbers, plates, licences and ID numbers are dummies.

export const ACCOUNTS: Account[] = [
  { id: 'PES-ADM-01', name: 'Admin', role: 'ADMIN', title: 'Control room' },
  { id: 'PES-PAT-101', name: 'Caller 1', role: 'CALLER', title: 'Caller' },
  { id: 'PES-DRV-01', name: 'Driver 1', role: 'DRIVER', title: 'Driver', vehicleId: 'AMB-01' },
  { id: 'PES-PRM-01', name: 'Paramedic 1', role: 'PARAMEDIC', title: 'Paramedic', vehicleId: 'AMB-01', paramedicId: 'PRM-01' },
  { id: 'PES-DOC-01', name: 'Doctor 1', role: 'EMERGENCY_DEPT', title: 'Emergency department' },
  { id: 'PES-PRT-01', name: 'Partner 1', role: 'PARTNER', title: 'Partner fleet', partner: 'Partner EMS' },
];

export const DEFAULT_SETTINGS: Settings = {
  etaWeight: 1,
  distanceWeight: 0.45,
  delayWeight: 0.3,
  alsBonus: 2,
  peakSeverity: 1,
  radiusKm: 5,
  maxPrimary: 5,
};

export const CALLER_PROFILE: Patient = {
  name: 'Caller 1',
  age: 21,
  sex: 'M',
  phone: '+91 00000 00101',
  aadhaar: 'XXXX-XXXX-4821',
  abha: '00-0000-0000-0001',
  bloodGroup: 'O+',
  allergies: 'Penicillin',
  insurer: 'Student health cover',
  policyNo: 'POLICY-0001',
  contact: 'Family contact, +91 00000 00102',
};

export const CHEST_PAIN_PATIENT: Patient = {
  name: 'Patient 1', age: 49, sex: 'M', phone: '+91 00000 00201', aadhaar: 'XXXX-XXXX-9314',
  abha: '00-0000-0000-0002', bloodGroup: 'B+', allergies: 'None known', insurer: 'Ayushman Bharat (AB-PMJAY)',
  policyNo: 'POLICY-0002', contact: 'Family contact, +91 00000 00202',
};

const driver = (n: number, name: string, phone: string, licence: string, uid: string, rest: Partial<Driver> = {}): Driver => ({
  id: `DRV-0${n}`, name, phone, licence, aadhaar: `XXXX-XXXX-${uid}`, ownership: 'PES', payDue: false, ...rest,
});
const medic = (n: number, name: string, phone: string, certification: Paramedic['certification'], uid: string, rest: Partial<Paramedic> = {}): Paramedic => ({
  id: `PRM-0${n}`, name, phone, certification, aadhaar: `XXXX-XXXX-${uid}`, ridesBike: false, ownership: 'PES', onDuty: true, payDue: false, ...rest,
});
const partnerFleet = { ownership: 'PARTNER', partner: 'Partner EMS' } as const;

const DRIVERS: Driver[] = [
  driver(1, 'Driver 1', '+91 00000 00301', 'KA00 00000000001', '7731'),
  driver(2, 'Driver 2', '+91 00000 00302', 'KA00 00000000002', '2290'),
  driver(3, 'Driver 3', '+91 00000 00303', 'KA00 00000000003', '5184'),
  driver(4, 'Driver 4', '+91 00000 00304', 'KA00 00000000004', '6042', partnerFleet),
  driver(5, 'Driver 5', '+91 00000 00305', 'KA00 00000000005', '8912', { ...partnerFleet, payDue: true }),
  driver(6, 'Bike medic 1', '+91 00000 00306', 'KA00 00000000006', '3119'),
];
const PARAMEDICS: Paramedic[] = [
  medic(1, 'Paramedic 1', '+91 00000 00401', 'EMT-P', '9104'),
  medic(2, 'Paramedic 2', '+91 00000 00402', 'Trauma', '4520'),
  medic(3, 'Paramedic 3', '+91 00000 00403', 'BSc EMS', '6673'),
  medic(4, 'Paramedic 4', '+91 00000 00404', 'EMT-B', '1388', partnerFleet),
  medic(5, 'Paramedic 5', '+91 00000 00405', 'EMT-P', '7445', partnerFleet),
  medic(6, 'Bike medic 1', '+91 00000 00306', 'EMT-P', '3119', { ridesBike: true }),
];

const vehicle = (id: string, callSign: string, plate: string, type: Vehicle['type'], home: string, crew: number, turnoutSec: number, serviceDueKm: number, rest: Partial<Vehicle> = {}): Vehicle => ({
  id, callSign, plate, type, home, turnoutSec, serviceDueKm,
  ownership: 'PES', reserve: false, status: 'AVAILABLE', node: nearestNode(placeById(home)), trip: null,
  driverId: `DRV-0${crew}`, paramedicId: `PRM-0${crew}`,
  gpsOn: true, equipmentOk: true, downSince: null, downMs: 0, callId: null, ...rest,
});

const vehicles = (): Vehicle[] => [
  vehicle('AMB-01', 'PES-ALS-01', 'KA 00 X 0001', 'ALS', 'INFOSYS', 1, 48, 1850),
  vehicle('AMB-02', 'PES-ALS-02', 'KA 00 X 0002', 'ALS', 'HOSPITAL', 2, 55, 3120),
  vehicle('AMB-03', 'PES-BLS-03', 'KA 00 X 0003', 'BLS', 'HOSA_ROAD', 3, 72, 920),
  vehicle('AMB-04', 'PTR-BLS-04', 'KA 00 X 0004', 'BLS', 'KUDLU_GATE', 4, 95, 253, partnerFleet),
  vehicle('AMB-05', 'PTR-ALS-05', 'KA 00 X 0005', 'ALS', 'HUSKUR_ROAD', 5, 84, 2200, partnerFleet),
  vehicle('BIKE-01', 'PES-BIKE-01', 'KA 00 X 0006', 'BIKE', 'KONAPPANA', 6, 30, 4200),
];

/** A fresh fleet. Unless told not to, it has one call in progress, produced by the real dispatcher. */
export function initialState(now: number, withCall = true): State {
  const empty: State = {
    now, startedAt: now, seq: 0, mode: 'RUSH', settings: DEFAULT_SETTINGS,
    vehicles: vehicles(), drivers: DRIVERS, paramedics: PARAMEDICS,
    calls: [], penalties: [], log: [], notice: null,
  };
  if (!withCall) return empty;
  const pickup = placeById('NEELADRI');
  const started = reducer(empty, {
    type: 'createCall',
    actor: 'Dispatcher',
    input: {
      callerId: 'helpline',
      triage: 'RED',
      complaint: 'Severe chest pain, sweating',
      node: nearestNode(pickup),
      place: pickup.name,
      screening: { infant: false, childbirth: false, ventilator: false },
      patient: CHEST_PAIN_PATIENT,
    },
  });
  return { ...started, notice: null };
}
