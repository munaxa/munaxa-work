/**
 * The demo starter company's configuration (demo-dataset.mjs adds its people): a small, believable
 * company for learning and showing Munaxa Work, the Work counterpart of munaxa-docs `seed:demo` (owner request, 30 Nov 2026). Opt-in: the loader
 * uses it only with `--dataset demo`, and only against a local or Testing host (target-guard.mjs).
 *
 * "Munaxa Demo Company" is fictional. It has six departments, fourteen positions and 24 employees
 * with ordinary Jordanian names, a manager for everyone but the general manager, annual and sick
 * leave with this year's balances, a working week, a basic salary with housing and transport allowances, a Jordan payroll profile for each job, an open December
 * payroll period, and a few leave requests (approved sick days, annual leave awaiting a manager).
 *
 * No real personal data: the people are invented, every e-mail is at example.test (RFC 2606, never
 * delivered), and no identifier of any kind (national number, passport, IBAN, phone) is generated.
 * Everything the loader creates is found again by a code starting `demo-` or a person number
 * starting `demo-p-`, so a second run creates nothing.
 */

export const PREFIX = 'demo';
export const CURRENCY = { code: 'JOD', exponent: 3 };
/** The company's founding date: every definition is effective from here, before any hire. */
export const EFFECTIVE_FROM = '2016-01-01';
/** The leave year the opening balances are for. */
export const LEAVE_YEAR_START = '2026-01-01';
export const DEFAULT_PERIOD = '2026-12';

export const UNIT_TYPES = [
  {
    code: `${PREFIX}-company`,
    name: { en: 'Company', ar: 'شركة' },
    ordinal: 1,
    allowedAtRoot: true,
    carriesLegalEntity: true,
  },
  {
    code: `${PREFIX}-department`,
    name: { en: 'Department', ar: 'قسم' },
    ordinal: 2,
    allowedParentCodes: [`${PREFIX}-company`],
    allowedAtRoot: false,
    carriesLegalEntity: false,
  },
];

export const COMPANY = {
  code: `${PREFIX}-co`,
  typeCode: `${PREFIX}-company`,
  name: { en: 'Munaxa Demo Company', ar: 'شركة مناكسا التجريبية' },
};

export const DEPARTMENTS = [
  { code: `${PREFIX}-exec`, name: { en: 'Management', ar: 'الإدارة العامة' } },
  { code: `${PREFIX}-hr`, name: { en: 'Human Resources', ar: 'الموارد البشرية' } },
  { code: `${PREFIX}-fin`, name: { en: 'Finance', ar: 'المالية' } },
  { code: `${PREFIX}-sales`, name: { en: 'Sales', ar: 'المبيعات' } },
  { code: `${PREFIX}-ops`, name: { en: 'Operations', ar: 'العمليات' } },
  { code: `${PREFIX}-it`, name: { en: 'Information Technology', ar: 'تكنولوجيا المعلومات' } },
].map((department) => ({ ...department, typeCode: `${PREFIX}-department` }));

export const LEGAL_ENTITY = {
  countryCode: 'JO',
  registeredName: { en: 'Munaxa Demo Company LLC', ar: 'شركة مناكسا التجريبية ذ.م.م' },
  registrationNumber: 'DEMO-REG-0001',
  currencyCode: CURRENCY.code,
};

/**
 * The company's working week (ISO days: 7 Sunday to 4 Thursday) and this year's fixed-date public
 * holidays. The code is the one the admin setup screen keeps. Holidays that follow the lunar
 * calendar (Eid al-Fitr, Eid al-Adha, the Hijri new year, the Prophet's birthday) are announced
 * each year and are left for the administrator to add.
 */
export const CALENDAR = {
  code: 'company-week',
  name: { en: 'Working week', ar: 'أسبوع العمل' },
  timeZone: 'Asia/Amman',
  workingDays: [7, 1, 2, 3, 4],
  holidays: [
    { onDate: '2026-01-01', name: { en: "New Year's Day", ar: 'رأس السنة الميلادية' } },
    { onDate: '2026-05-01', name: { en: 'Labour Day', ar: 'عيد العمال' } },
    { onDate: '2026-05-25', name: { en: 'Independence Day', ar: 'عيد الاستقلال' } },
    { onDate: '2026-12-25', name: { en: 'Christmas Day', ar: 'عيد الميلاد المجيد' } },
  ],
};

/** Every job's contract: open-ended, 40 hours over the five-day week. */
export const CONTRACT = { contractTypeCode: 'indefinite', workingHoursPerWeek: 40 };

const position = (code, en, ar, department, budgetedHeadcount) => ({
  code: `${PREFIX}-pos-${code}`,
  title: { en, ar },
  departmentCode: `${PREFIX}-${department}`,
  budgetedHeadcount,
});

export const POSITIONS = [
  position('general-manager', 'General Manager', 'المدير العام', 'exec', 1),
  position('hr-manager', 'HR Manager', 'مدير الموارد البشرية', 'hr', 1),
  position('hr-specialist', 'HR Specialist', 'أخصائي موارد بشرية', 'hr', 3),
  position('finance-manager', 'Finance Manager', 'المدير المالي', 'fin', 1),
  position('accountant', 'Accountant', 'محاسب', 'fin', 4),
  position('sales-manager', 'Sales Manager', 'مدير المبيعات', 'sales', 1),
  position('sales-representative', 'Sales Representative', 'مندوب مبيعات', 'sales', 6),
  position('operations-manager', 'Operations Manager', 'مدير العمليات', 'ops', 1),
  position('operations-supervisor', 'Operations Supervisor', 'مشرف عمليات', 'ops', 2),
  position('operations-coordinator', 'Operations Coordinator', 'منسق عمليات', 'ops', 3),
  position('warehouse-officer', 'Warehouse Officer', 'أمين مستودع', 'ops', 4),
  position('it-manager', 'IT Manager', 'مدير تكنولوجيا المعلومات', 'it', 1),
  position('software-developer', 'Software Developer', 'مطور برمجيات', 'it', 3),
  position('it-support', 'IT Support Specialist', 'أخصائي دعم فني', 'it', 3),
];

/** 8-hour days, in the minutes the leave ledger keeps. */
const DAY_MINUTES = 8 * 60;

export const ANNUAL_LEAVE = {
  type: {
    code: `${PREFIX}-annual`,
    name: { en: 'Annual leave', ar: 'إجازة سنوية' },
    unit: 'days',
    paidTreatmentCode: 'full-pay',
    accrues: false,
  },
  policy: {
    code: `${PREFIX}-annual-policy`,
    name: { en: 'Annual leave policy', ar: 'سياسة الإجازة السنوية' },
    approvalsRequired: 1,
    // The demo's requests carry fixed December 2026 dates (so a rerun finds them); allowing a
    // year's back-dating keeps a load after those dates working (review M-1).
    limits: { maximumBackdateDays: 365 },
  },
  // Labour Law Art. 61: 14 days a year, 21 after five years with the same employer.
  minutesFor: (employee) => (yearsOfService(employee) >= 5 ? 21 : 14) * DAY_MINUTES,
};

export const SICK_LEAVE = {
  type: {
    code: `${PREFIX}-sick`,
    name: { en: 'Sick leave', ar: 'إجازة مرضية' },
    unit: 'days',
    paidTreatmentCode: 'full-pay',
    accrues: false,
  },
  // Recorded by HR from a medical report, often after the employee is back, so it needs no
  // approval (submitting approves it) and may be dated up to a year back.
  policy: {
    code: `${PREFIX}-sick-policy`,
    name: { en: 'Sick leave policy', ar: 'سياسة الإجازة المرضية' },
    approvalsRequired: 0,
    limits: { maximumBackdateDays: 365 },
  },
  // Labour Law Art. 65: 14 days a year on full pay.
  minutesFor: () => 14 * DAY_MINUTES,
};

export const ATTENDANCE_POLICY = {
  code: `${PREFIX}-attendance-policy`,
  name: { en: 'Office attendance policy', ar: 'سياسة الحضور المكتبي' },
  lateToleranceMinutes: 10,
  earlyDepartureToleranceMinutes: 10,
};
export const SHIFT = {
  code: `${PREFIX}-day-shift`,
  name: { en: 'Office hours', ar: 'الدوام المكتبي' },
  kind: 'fixed',
  startLocal: '08:00',
  endLocal: '16:00',
  graceInMinutes: 10,
  graceOutMinutes: 10,
};
export const SHIFT_SEGMENTS = [
  { sequence: 1, kind: 'work', startLocal: '08:00', endLocal: '12:00', paid: true },
  { sequence: 2, kind: 'break', startLocal: '12:00', endLocal: '12:30', paid: true },
  { sequence: 3, kind: 'work', startLocal: '12:30', endLocal: '16:00', paid: true },
];
/** Sunday to Thursday; cycle day 0 is the Sunday the anchor names (3 Jan 2016). */
export const SCHEDULE = {
  code: `${PREFIX}-week`,
  name: { en: 'Sunday to Thursday', ar: 'من الأحد إلى الخميس' },
  zone: 'Asia/Amman',
  cycleLengthDays: 7,
  cycleAnchorDate: '2016-01-03',
  workingPositions: [0, 1, 2, 3, 4],
};

const component = (code, en, ar, kind, payrollTreatmentCode) => ({
  code: `${PREFIX}-${code}`,
  name: { en, ar },
  kind,
  calculationBasis: 'fixed_amount',
  roundingMode: 'half-up',
  recurrence: 'recurring',
  payrollTreatmentCode,
  proratable: true,
});

/**
 * Payroll treatment codes. `basic` is the Jordan pack's alias for `jo.basic`. The pack's own code for
 * a fixed monthly allowance, `jo.fixed_allowance`, cannot be stored: Compensation accepts only
 * `[a-z0-9-]` codes (finding F-1 in the report). `fixed-allowance` is therefore unknown to the pack,
 * which taxes it and includes it in the Social Security wage (the right treatment for a fixed
 * housing or transport allowance) and asks on the payslip for the component to be classified.
 */
export const COMPONENTS = [
  {
    definition: component('basic-salary', 'Basic salary', 'الراتب الأساسي', 'base', 'basic'),
    mandatory: true,
    amountFor: (employee) => employee.pay.basic,
  },
  {
    definition: component(
      'housing-allowance',
      'Housing allowance',
      'بدل السكن',
      'allowance',
      'fixed-allowance',
    ),
    mandatory: false,
    amountFor: (employee) => employee.pay.housing,
  },
  {
    definition: component(
      'transport-allowance',
      'Transport allowance',
      'بدل المواصلات',
      'allowance',
      'fixed-allowance',
    ),
    mandatory: false,
    amountFor: (employee) => employee.pay.transport,
  },
];

export const PLAN = {
  code: `${PREFIX}-standard-plan`,
  name: { en: 'Standard pay plan', ar: 'خطة الأجور القياسية' },
  defaultCurrencyCode: CURRENCY.code,
  defaultCurrencyExponent: CURRENCY.exponent,
};

export const PAYROLL_GROUP = {
  code: `${PREFIX}-monthly`,
  name: { en: 'Monthly payroll', ar: 'الرواتب الشهرية' },
  payFrequency: 'monthly',
  permittedCurrencies: [{ code: CURRENCY.code, exponent: CURRENCY.exponent }],
  prorationBasis: 'calendar_days',
  roundingMode: 'half-up',
  paysSuspended: false,
  expenseAccount: '6100',
  deductionAccount: '2300',
  payableAccount: '2100',
  paymentMethodCode: 'bank-transfer',
};

export const pad = (value, width) => String(value).padStart(width, '0');

/** The payroll period for a `YYYY-MM` month: the whole month, paid on its 25th. */
export const payrollPeriod = (month) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new RangeError(`not a YYYY-MM month: ${month}`);
  const [year, monthNumber] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return {
    code: `${PREFIX}-${month}`,
    periodStart: `${month}-01`,
    periodEnd: `${month}-${pad(lastDay, 2)}`,
    paymentDate: `${month}-25`,
  };
};

/** Whole years from the start date to the leave year. */
export const yearsOfService = (employee) => {
  const [startYear, startMonth, startDay] = employee.startDate.split('-').map(Number);
  const [year, month, day] = LEAVE_YEAR_START.split('-').map(Number);
  const beforeAnniversary = month < startMonth || (month === startMonth && day < startDay);
  return year - startYear - (beforeAnniversary ? 1 : 0);
};
