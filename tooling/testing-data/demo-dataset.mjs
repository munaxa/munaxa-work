/**
 * The demo starter dataset: the company configured in demo-company.mjs, its 24 people, and a few
 * leave requests, in the shape load-steps.mjs reads. See demo-company.mjs for what it is and why.
 */

import {
  ANNUAL_LEAVE,
  ATTENDANCE_POLICY,
  CALENDAR,
  COMPANY,
  COMPONENTS,
  CONTRACT,
  CURRENCY,
  DEFAULT_PERIOD,
  DEPARTMENTS,
  EFFECTIVE_FROM,
  LEAVE_YEAR_START,
  LEGAL_ENTITY,
  PAYROLL_GROUP,
  PLAN,
  POSITIONS,
  PREFIX,
  SCHEDULE,
  SHIFT,
  SHIFT_SEGMENTS,
  SICK_LEAVE,
  UNIT_TYPES,
  pad,
  payrollPeriod,
} from './demo-company.mjs';

export { COMPONENTS, DEPARTMENTS, POSITIONS } from './demo-company.mjs';

/**
 * The people: [given en, given ar, family en, family ar, position, start date, basic JOD, born,
 * married with dependants]. The first of each department is its manager; the general manager
 * manages the department managers.
 */
const PEOPLE = [
  ['Omar', 'عمر', 'Haddad', 'حداد', 'general-manager', '2016-02-01', 3500, '1974-05-12', true],
  ['Lina', 'لينا', 'Khoury', 'خوري', 'hr-manager', '2017-03-15', 1800, '1982-09-03', true],
  ['Sami', 'سامي', 'Nassar', 'نصار', 'hr-specialist', '2021-06-01', 850, '1992-01-22', false],
  ['Dana', 'دانا', 'Saleh', 'صالح', 'hr-specialist', '2024-02-11', 780, '1996-11-08', false],
  ['Khaled', 'خالد', 'Mansour', 'منصور', 'finance-manager', '2016-09-01', 2000, '1979-03-30', true],
  ['Rania', 'رانيا', 'Abbadi', 'العبادي', 'accountant', '2019-01-06', 900, '1988-07-14', true],
  ['Yousef', 'يوسف', 'Tarawneh', 'الطراونة', 'accountant', '2022-08-21', 820, '1994-12-02', false],
  ['Hala', 'هالة', 'Qasem', 'قاسم', 'accountant', '2026-03-01', 700, '1999-04-19', false],
  ['Faris', 'فارس', 'Odeh', 'عودة', 'sales-manager', '2018-04-01', 1900, '1984-10-27', true],
  [
    'Noor',
    'نور',
    'Hamdan',
    'حمدان',
    'sales-representative',
    '2020-10-04',
    650,
    '1993-02-16',
    false,
  ],
  [
    'Ahmad',
    'أحمد',
    'Shami',
    'الشامي',
    'sales-representative',
    '2021-01-10',
    620,
    '1991-08-05',
    true,
  ],
  ['Maya', 'مايا', 'Azzam', 'عزام', 'sales-representative', '2023-05-14', 600, '1997-06-25', false],
  [
    'Zaid',
    'زيد',
    'Masri',
    'المصري',
    'sales-representative',
    '2026-09-06',
    580,
    '2000-01-11',
    false,
  ],
  [
    'Tariq',
    'طارق',
    'Zoubi',
    'الزعبي',
    'operations-manager',
    '2017-07-02',
    1700,
    '1981-12-09',
    true,
  ],
  [
    'Basel',
    'باسل',
    'Khatib',
    'الخطيب',
    'operations-supervisor',
    '2019-11-03',
    900,
    '1987-03-04',
    true,
  ],
  [
    'Hiba',
    'هبة',
    'Rawashdeh',
    'الرواشدة',
    'operations-coordinator',
    '2022-01-16',
    620,
    '1995-09-18',
    false,
  ],
  [
    'Suha',
    'سهى',
    'Jaber',
    'جابر',
    'operations-coordinator',
    '2024-06-02',
    600,
    '1998-05-07',
    false,
  ],
  ['Majed', 'ماجد', 'Smadi', 'الصمادي', 'warehouse-officer', '2020-03-08', 520, '1990-10-30', true],
  [
    'Rami',
    'رامي',
    'Bataineh',
    'البطاينة',
    'warehouse-officer',
    '2023-09-17',
    500,
    '1996-02-28',
    false,
  ],
  ['Nabil', 'نبيل', 'Daoud', 'داود', 'it-manager', '2018-01-07', 2100, '1983-06-21', true],
  ['Leen', 'لين', 'Hijazi', 'حجازي', 'software-developer', '2021-04-04', 1300, '1994-04-02', false],
  [
    'Kareem',
    'كريم',
    'Shaheen',
    'شاهين',
    'software-developer',
    '2022-10-02',
    1200,
    '1995-08-13',
    false,
  ],
  ['Ruba', 'ربى', 'Kurdi', 'الكردي', 'it-support', '2023-01-15', 700, '1997-12-24', false],
  ['Ammar', 'عمار', 'Najjar', 'النجار', 'it-support', '2025-02-02', 650, '1998-03-15', false],
];

const MANAGER_POSITIONS = new Set([
  'hr-manager',
  'finance-manager',
  'sales-manager',
  'operations-manager',
  'it-manager',
]);

const roundJod = (value) => Math.round(value / 5) * 5;

const buildRoster = () => {
  const positions = new Map(POSITIONS.map((one) => [one.code, one]));
  const managerOf = new Map();
  const roster = PEOPLE.map((row, index) => {
    const [givenEn, givenAr, familyEn, familyAr, positionKey, startDate, basic, born, family] = row;
    const positionCode = `${PREFIX}-pos-${positionKey}`;
    const number = pad(index + 1, 3);
    const isManager = MANAGER_POSITIONS.has(positionKey) || positionKey === 'general-manager';
    return {
      index,
      personNumber: `${PREFIX}-p-${number}`,
      externalEmployeeNumber: `DEMO-${1000 + index + 1}`,
      legalName: { en: `${givenEn} ${familyEn}`, ar: `${givenAr} ${familyAr}` },
      dateOfBirth: born,
      email: `${givenEn}.${familyEn}`.toLowerCase() + '@example.test',
      employmentTypeCode: 'permanent',
      startDate,
      departmentCode: positions.get(positionCode).departmentCode,
      positionCode,
      positionKey,
      isManager,
      pay: {
        basic: String(basic * 1000),
        housing: String(roundJod(basic * 0.2) * 1000),
        transport: String((isManager ? 100 : 40) * 1000),
      },
      statutoryProfile: {
        residency: 'resident',
        nationality: 'jordanian',
        familyStatusCertificateFiled: family,
        claimsDependantsExemption: family,
        ssc: { category: 'private_sector' },
      },
    };
  });
  for (const employee of roster) {
    if (employee.isManager) managerOf.set(employee.departmentCode, employee);
  }
  const generalManager = roster[0];
  return roster.map((employee) => ({
    ...employee,
    managerNumber:
      employee === generalManager
        ? undefined
        : employee.isManager
          ? generalManager.personNumber
          : managerOf.get(employee.departmentCode).personNumber,
  }));
};

export const ROSTER = buildRoster();

/**
 * A few leave requests, so the leave screens, balances and the managers' queues are not empty.
 * Sick leave needs no approval, so it is approved on submission; annual leave waits for a manager.
 */
export const LEAVE_REQUESTS = [
  {
    personNumber: 'demo-p-003',
    leaveCode: `${PREFIX}-sick`,
    fromDate: '2026-10-11',
    toDate: '2026-10-12',
  },
  {
    personNumber: 'demo-p-010',
    leaveCode: `${PREFIX}-sick`,
    fromDate: '2026-11-03',
    toDate: '2026-11-03',
  },
  {
    personNumber: 'demo-p-018',
    leaveCode: `${PREFIX}-sick`,
    fromDate: '2026-11-16',
    toDate: '2026-11-17',
  },
  {
    personNumber: 'demo-p-006',
    leaveCode: `${PREFIX}-annual`,
    fromDate: '2026-12-20',
    toDate: '2026-12-24',
  },
  {
    personNumber: 'demo-p-011',
    leaveCode: `${PREFIX}-annual`,
    fromDate: '2026-12-27',
    toDate: '2026-12-31',
  },
  {
    personNumber: 'demo-p-021',
    leaveCode: `${PREFIX}-annual`,
    fromDate: '2026-12-13',
    toDate: '2026-12-17',
  },
];

export const DEMO_DATASET = {
  name: 'demo',
  prefix: PREFIX,
  currency: CURRENCY,
  effectiveFrom: EFFECTIVE_FROM,
  unitTypes: UNIT_TYPES,
  company: COMPANY,
  departments: DEPARTMENTS,
  legalEntity: LEGAL_ENTITY,
  positions: POSITIONS,
  calendar: CALENDAR,
  contract: CONTRACT,
  activateEmployments: true,
  leave: [ANNUAL_LEAVE, SICK_LEAVE],
  attendancePolicy: ATTENDANCE_POLICY,
  shift: SHIFT,
  shiftSegments: SHIFT_SEGMENTS,
  schedule: SCHEDULE,
  components: COMPONENTS,
  plan: PLAN,
  payrollGroup: PAYROLL_GROUP,
  deductions: [],
  defaultPeriod: DEFAULT_PERIOD,
  payrollPeriod,
  defaultEmployees: ROSTER.length,
  roster: (count = ROSTER.length) => {
    if (count !== ROSTER.length) {
      throw new RangeError(`the demo dataset has exactly ${ROSTER.length} employees`);
    }
    return ROSTER;
  },
  // Balances are for this leave year; someone hired during it starts on the hire date.
  entitlementDate: (employee) =>
    employee.startDate > LEAVE_YEAR_START ? employee.startDate : LEAVE_YEAR_START,
  leaveRequests: LEAVE_REQUESTS,
};
