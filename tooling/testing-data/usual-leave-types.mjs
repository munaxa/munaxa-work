/**
 * The usual leave types, as the admin's "Add the usual leave types" button makes them
 * (apps/admin/src/leave/usual-leave-types.ts, owner ask 5 Dec 2026). A copy for the Testing loader,
 * which runs plain Node; apps/admin/src/leave/usual-leave-types.test.ts keeps the two the same.
 */
export const USUAL_LEAVE_TYPES = Object.freeze(
[
  {
    "code": "annual",
    "name": {
      "en": "Annual leave",
      "ar": "إجازة سنوية"
    },
    "unit": "days",
    "paid": true,
    "steps": [
      "line_manager",
      "hr"
    ],
    "limits": {
      "maximumBackdateDays": 7
    }
  },
  {
    "code": "sick",
    "name": {
      "en": "Sick leave",
      "ar": "إجازة مرضية"
    },
    "unit": "days",
    "paid": true,
    "steps": [
      "company_doctor",
      "line_manager",
      "hr"
    ],
    "documentBeyondMinutes": 480,
    "limits": {
      "maximumPerYearMinutes": 6720,
      "maximumBackdateDays": 30
    }
  },
  {
    "code": "hospital-sick",
    "name": {
      "en": "Hospital sick leave",
      "ar": "إجازة مرضية للعلاج في المستشفى"
    },
    "unit": "days",
    "paid": true,
    "steps": [
      "company_doctor",
      "line_manager",
      "hr"
    ],
    "documentBeyondMinutes": 0,
    "limits": {
      "maximumPerYearMinutes": 6720,
      "maximumBackdateDays": 30
    }
  },
  {
    "code": "unpaid",
    "name": {
      "en": "Unpaid leave",
      "ar": "إجازة بدون راتب"
    },
    "unit": "days",
    "paid": false,
    "steps": [
      "line_manager",
      "hr"
    ],
    "limits": {
      "maximumBackdateDays": 7
    }
  },
  {
    "code": "paternity",
    "name": {
      "en": "Paternity leave",
      "ar": "إجازة أبوة"
    },
    "unit": "days",
    "paid": true,
    "steps": [
      "line_manager",
      "hr"
    ],
    "documentBeyondMinutes": 0,
    "limits": {
      "maximumPerRequestMinutes": 1440,
      "maximumBackdateDays": 30
    }
  },
  {
    "code": "hajj",
    "name": {
      "en": "Hajj leave",
      "ar": "إجازة الحج"
    },
    "unit": "days",
    "paid": true,
    "steps": [
      "line_manager",
      "hr"
    ],
    "limits": {
      "maximumPerRequestMinutes": 6720,
      "minimumServiceMonths": 60
    }
  },
  {
    "code": "bereavement-first-degree",
    "name": {
      "en": "Bereavement leave (first-degree relative)",
      "ar": "إجازة وفاة قريب من الدرجة الأولى"
    },
    "unit": "days",
    "paid": true,
    "steps": [
      "line_manager",
      "hr"
    ],
    "limits": {
      "maximumPerRequestMinutes": 1440,
      "maximumBackdateDays": 30
    }
  },
  {
    "code": "bereavement-second-degree",
    "name": {
      "en": "Bereavement leave (second-degree relative)",
      "ar": "إجازة وفاة قريب من الدرجة الثانية"
    },
    "unit": "days",
    "paid": true,
    "steps": [
      "line_manager",
      "hr"
    ],
    "limits": {
      "maximumPerRequestMinutes": 960,
      "maximumBackdateDays": 30
    }
  },
  {
    "code": "marriage",
    "name": {
      "en": "Marriage leave",
      "ar": "إجازة زواج"
    },
    "unit": "days",
    "paid": true,
    "steps": [
      "line_manager",
      "hr"
    ],
    "documentBeyondMinutes": 0,
    "limits": {
      "maximumPerRequestMinutes": 1440,
      "maximumBackdateDays": 30
    }
  },
  {
    "code": "official-mission",
    "name": {
      "en": "Official mission",
      "ar": "مهمة رسمية"
    },
    "unit": "days",
    "paid": true,
    "steps": [
      "line_manager",
      "hr"
    ],
    "limits": {
      "maximumBackdateDays": 7
    }
  },
  {
    "code": "work-from-home",
    "name": {
      "en": "Work from home",
      "ar": "العمل من المنزل"
    },
    "unit": "days",
    "paid": true,
    "steps": [
      "line_manager",
      "hr"
    ],
    "limits": {
      "maximumBackdateDays": 7
    }
  },
  {
    "code": "personal-hourly",
    "name": {
      "en": "Personal leave (hours)",
      "ar": "مغادرة شخصية (بالساعات)"
    },
    "unit": "hours",
    "paid": true,
    "steps": [
      "line_manager",
      "hr"
    ],
    "limits": {
      "hourlyMinimumMinutes": 30,
      "hourlyMaximumPerDayMinutes": 240,
      "hourlyMaximumPerMonthMinutes": 480,
      "maximumBackdateDays": 7
    }
  },
  {
    "code": "sick-hourly",
    "name": {
      "en": "Sick leave (hours)",
      "ar": "مغادرة مرضية (بالساعات)"
    },
    "unit": "hours",
    "paid": true,
    "steps": [
      "line_manager",
      "hr"
    ],
    "limits": {
      "hourlyMinimumMinutes": 30,
      "hourlyMaximumPerDayMinutes": 240,
      "maximumBackdateDays": 7
    }
  },
  {
    "code": "unpaid-hourly",
    "name": {
      "en": "Unpaid leave (hours)",
      "ar": "مغادرة بدون راتب (بالساعات)"
    },
    "unit": "hours",
    "paid": false,
    "steps": [
      "line_manager",
      "hr"
    ],
    "limits": {
      "hourlyMinimumMinutes": 30,
      "maximumBackdateDays": 7
    }
  },
  {
    "code": "business-hourly",
    "name": {
      "en": "Business leave (hours)",
      "ar": "مغادرة عمل (بالساعات)"
    },
    "unit": "hours",
    "paid": true,
    "steps": [
      "line_manager",
      "hr"
    ],
    "limits": {
      "hourlyMinimumMinutes": 30,
      "maximumBackdateDays": 7
    }
  }
]
);
