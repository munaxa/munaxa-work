/// Every word the app shows, in English and Arabic.
///
/// "Munaxa" is a name and is never translated or transliterated: Arabic screens write it in Latin
/// letters, exactly as English ones do (owner rule, 1 December 2026).
class S {
  const S._(this.language);

  static const S en = S._('en');
  static const S ar = S._('ar');

  static S of(String language) => language == 'ar' ? ar : en;

  final String language;

  bool get isArabic => language == 'ar';

  String _t(String english, String arabic) => isArabic ? arabic : english;

  // Brand and sign-in
  String get appName => 'Munaxa Work';
  String get signInWelcome => _t('Welcome back', 'أهلًا بعودتك');
  String get signInTagline => _t('Your work, in your pocket', 'عملك في جيبك');
  String get email => _t('Work email', 'البريد الإلكتروني للعمل');
  String get password => _t('Password', 'كلمة المرور');
  String get showPassword => _t('Show password', 'إظهار كلمة المرور');
  String get hidePassword => _t('Hide password', 'إخفاء كلمة المرور');
  String get signInButton => _t('Sign in', 'تسجيل الدخول');
  String get signingIn => _t('Signing in…', 'جارٍ تسجيل الدخول…');
  String get forgotPassword => _t('Forgot your password?', 'نسيت كلمة المرور؟');
  String get orDivider => _t('or', 'أو');
  String get signInWithCompany => _t('Sign in with Microsoft or Google', 'تسجيل الدخول عبر Microsoft أو Google');
  String get waitingForBrowser => _t('Waiting for the browser…', 'بانتظار المتصفح…');
  String get fillBoth => _t('Enter your email and password.', 'أدخل بريدك الإلكتروني وكلمة المرور.');

  // Employee number sign-in (Work ADR-0083): the organisation, the number, the password.
  String get organization => _t('Organisation', 'المؤسسة');
  String get changeOrganization => _t('Change', 'تغيير');
  String get organizationHint =>
      _t('The short name your employer gave you', 'الاسم المختصر الذي أعطاك إياه صاحب العمل');
  String get withEmployeeNumber => _t('Sign in with your employee number', 'تسجيل الدخول بالرقم الوظيفي');
  String get withEmail => _t('Sign in with your email', 'تسجيل الدخول بالبريد الإلكتروني');
  String get fillNumber =>
      _t('Enter your organisation, employee number and password.', 'أدخل المؤسسة والرقم الوظيفي وكلمة المرور.');
  String get numberNotMatching => _t(
    'That employee number and password do not match. Check them and try again.',
    'الرقم الوظيفي وكلمة المرور غير متطابقين. تحقّق منهما وحاول مرة أخرى.',
  );
  String get haveSetupCode =>
      _t('First time, or have a setup code from your manager?', 'أول مرة، أو لديك رمز إعداد من مديرك؟');

  // Setup code from the administrator (Identity ADR-0015)
  String get setupTitle => _t('Set your password', 'عيّن كلمة المرور');
  String get setupBody => _t(
    'Your administrator gives you an 8-digit setup code in Munaxa Work. It works once, for 3 days.',
    'يعطيك المسؤول رمز إعداد من 8 أرقام في Munaxa Work. يعمل مرة واحدة، لمدة 3 أيام.',
  );
  String get setupCode => _t('Setup code', 'رمز الإعداد');
  String get fillSetup => _t(
    'Enter your organisation, employee number and the 8-digit setup code.',
    'أدخل المؤسسة والرقم الوظيفي ورمز الإعداد المكوّن من 8 أرقام.',
  );
  String get passwordSet =>
      _t('Your password is set. Sign in with it now.', 'تم تعيين كلمة المرور. سجّل الدخول بها الآن.');
  String setupError(String code, {int? retryAfterSeconds}) => switch (code) {
    'invalid_code' => _t(
      'That code is not right, or it is not for this employee number. Try again.',
      'الرمز غير صحيح، أو ليس لهذا الرقم الوظيفي. حاول مرة أخرى.',
    ),
    'expired' => _t(
      'That code has ended or was tried too many times. Ask your administrator for a new one.',
      'انتهت صلاحية الرمز أو جُرّب مرات كثيرة. اطلب رمزًا جديدًا من المسؤول.',
    ),
    _ => resetError(code, retryAfterSeconds: retryAfterSeconds),
  };

  // Two-step
  String get twoStepTitle => _t('Two-step sign-in', 'التحقق بخطوتين');
  String get twoStepBody =>
      _t('Enter the 6-digit code from your authenticator app.', 'أدخل الرمز المكوّن من 6 أرقام من تطبيق المصادقة.');
  String get twoStepCode => _t('6-digit code', 'رمز من 6 أرقام');
  String get recoveryBody => _t(
    'Enter one of the recovery codes you saved when you set up two-step sign-in.',
    'أدخل أحد رموز الاسترداد التي حفظتها عند إعداد التحقق بخطوتين.',
  );
  String get recoveryCode => _t('Recovery code', 'رمز الاسترداد');
  String get useRecoveryCode => _t('Use a recovery code instead', 'استخدام رمز استرداد بدلًا من ذلك');
  String get useAuthenticator => _t('Use my authenticator app', 'استخدام تطبيق المصادقة');
  String get verify => _t('Continue', 'متابعة');
  String get back => _t('Back', 'رجوع');

  // Organisation choice
  String get chooseCompanyTitle => _t('Choose your company', 'اختر شركتك');
  String get chooseCompanyBody => _t('Your account belongs to more than one company.', 'حسابك ينتمي إلى أكثر من شركة.');

  String signInError(String code, {int? retryAfterSeconds}) => switch (code) {
    'invalid_credentials' => _t(
      'That email and password do not match. Check them and try again.',
      'البريد الإلكتروني وكلمة المرور غير متطابقين. تحقّق منهما وحاول مرة أخرى.',
    ),
    'invalid_code' => _t('That code is not right. Try again.', 'الرمز غير صحيح. حاول مرة أخرى.'),
    'expired' => _t('That took too long. Please sign in again.', 'استغرق ذلك وقتًا طويلًا. سجّل الدخول مرة أخرى.'),
    'locked' => _t(
      'Too many wrong codes. Two-step sign-in is paused for a while; try again later.',
      'رموز خاطئة كثيرة. أُوقف التحقق بخطوتين مؤقتًا؛ حاول لاحقًا.',
    ),
    'slow_down' =>
      retryAfterSeconds == null || retryAfterSeconds < 60
          ? _t('Too many tries. Wait a minute, then try again.', 'محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.')
          : _t(
              'Too many tries. Wait ${(retryAfterSeconds / 60).ceil()} minutes, then try again.',
              'محاولات كثيرة. انتظر ${(retryAfterSeconds / 60).ceil()} دقيقة ثم حاول مرة أخرى.',
            ),
    'two_step_setup_required' => _t(
      'Your company asks for two-step sign-in. Set it up once in the browser to continue.',
      'تطلب شركتك التحقق بخطوتين. أعدّه مرة واحدة في المتصفح للمتابعة.',
    ),
    'password_change_required' => _t(
      'You need to choose a new password. Continue in the browser to set it.',
      'عليك اختيار كلمة مرور جديدة. تابع في المتصفح لتعيينها.',
    ),
    'cancelled' => _t('Sign-in was closed before it finished.', 'أُغلق تسجيل الدخول قبل أن يكتمل.'),
    'passkey_required' => _t(
      'Your company signs you in with a passkey, not a password. Tap "Sign in with a passkey". New phone? '
          'Ask HR or your administrator for a setup code.',
      'تسجّلك شركتك بمفتاح مرور وليس بكلمة مرور. اضغط "تسجيل الدخول بمفتاح مرور". هاتف جديد؟ '
          'اطلب رمز إعداد من الموارد البشرية أو المسؤول.',
    ),
    'passkey_none' => _t(
      'This phone has no Munaxa passkey yet. Sign in with your password, then add one.',
      'لا يوجد على هذا الهاتف مفتاح مرور لـ Munaxa بعد. سجّل الدخول بكلمة المرور ثم أضف واحدًا.',
    ),
    'invalid_passkey' => _t(
      'That passkey was not accepted. It may have been removed. Sign in with your password.',
      'لم يُقبل مفتاح المرور هذا، وربما أُزيل. سجّل الدخول بكلمة المرور.',
    ),
    'passkey_unsupported' => _t(
      'This phone cannot use passkeys. Sign in with your password.',
      'لا يمكن لهذا الهاتف استخدام مفاتيح المرور. سجّل الدخول بكلمة المرور.',
    ),
    'passkey_off' => _t(
      'Passkeys are not switched on for Munaxa yet. Sign in with your password.',
      'مفاتيح المرور غير مفعّلة في Munaxa بعد. سجّل الدخول بكلمة المرور.',
    ),
    'passkey_failed' => _t('The passkey did not finish. Please try again.', 'لم يكتمل مفتاح المرور. حاول مرة أخرى.'),
    'offline' => _t(
      'No connection. Check your internet and try again.',
      'لا يوجد اتصال. تحقّق من الإنترنت وحاول مرة أخرى.',
    ),
    'access_denied' => _t('Sign-in was refused.', 'رُفض تسجيل الدخول.'),
    'company_sign_in_not_offered' => _t(
      'Your company does not use Microsoft or Google sign-in with Munaxa. Sign in with your password.',
      'لا تستخدم شركتك تسجيل الدخول عبر Microsoft أو Google مع Munaxa. سجّل الدخول بكلمة المرور.',
    ),
    'company_sign_in_failed' => _t(
      'Microsoft or Google sign-in did not finish. Please try again.',
      'لم يكتمل تسجيل الدخول عبر Microsoft أو Google. حاول مرة أخرى.',
    ),
    _ => _t('Sign-in did not finish. Please try again.', 'لم يكتمل تسجيل الدخول. حاول مرة أخرى.'),
  };

  /// These errors are solved in the browser: the screen offers to continue there.
  String get signInWithPasskey => _t('Sign in with a passkey', 'تسجيل الدخول بمفتاح مرور');

  bool needsBrowser(String code) => code == 'two_step_setup_required' || code == 'password_change_required';
  String get continueInBrowser => _t('Continue in the browser', 'المتابعة في المتصفح');
  String get emailFirst => _t(
    'Type your work email first, then choose Microsoft or Google.',
    'اكتب بريد العمل أولًا، ثم اختر Microsoft أو Google.',
  );

  // Forgotten password, on the app's own screens
  String get resetTitle => _t('Reset your password', 'إعادة تعيين كلمة المرور');
  String get resetEmailBody =>
      _t('Type your work email. We will email you an 8-digit code.', 'اكتب بريد العمل. سنرسل إليك رمزًا من 8 أرقام.');
  String get sendCode => _t('Email me a code', 'أرسل لي رمزًا');
  String resetCodeBody(String email) => _t(
    'If $email has a Munaxa account, a code is on its way. Type it here.',
    'إذا كان للعنوان $email حساب في Munaxa فالرمز في طريقه إليك. اكتبه هنا.',
  );
  String get resetCode => _t('8-digit code', 'رمز من 8 أرقام');
  String get sendAnotherCode => _t('Send a new code', 'إرسال رمز جديد');
  String get newPasswordBody => _t('Choose a new password.', 'اختر كلمة مرور جديدة.');
  String get newPassword => _t('New password', 'كلمة المرور الجديدة');
  String get repeatPassword => _t('New password again', 'كلمة المرور الجديدة مرة أخرى');
  String get passwordsDiffer => _t('The two passwords are not the same.', 'كلمتا المرور غير متطابقتين.');
  String get savePassword => _t('Save password', 'حفظ كلمة المرور');
  String get passwordChanged =>
      _t('Your password is changed. Sign in with it now.', 'تم تغيير كلمة المرور. سجّل الدخول بها الآن.');
  String get backToSignIn => _t('Back to sign in', 'العودة إلى تسجيل الدخول');

  String resetError(String code, {int? retryAfterSeconds}) => switch (code) {
    'invalid_code' => _t('That code is not right. Try again.', 'الرمز غير صحيح. حاول مرة أخرى.'),
    'expired' => _t('That code has ended. Ask for a new one.', 'انتهت صلاحية هذا الرمز. اطلب رمزًا جديدًا.'),
    'password_rejected' => _t(
      'That password is not allowed. Choose a longer one that is not common and not one you used before.',
      'كلمة المرور هذه غير مسموحة. اختر كلمة أطول، غير شائعة ولم تستخدمها من قبل.',
    ),
    'reset_not_offered' => _t(
      'Your company resets passwords for you. Ask your administrator.',
      'تتولى شركتك إعادة تعيين كلمات المرور. اسأل المسؤول.',
    ),
    _ => signInError(code, retryAfterSeconds: retryAfterSeconds),
  };

  String get otherLanguage => isArabic ? 'English' : 'العربية';

  // App lock
  String get lockedTitle => _t('Welcome back', 'أهلًا بعودتك');
  String get lockedBody =>
      _t('Use your fingerprint or face to open Munaxa Work.', 'استخدم بصمتك أو وجهك لفتح Munaxa Work.');
  String get unlock => _t('Use fingerprint or face', 'استخدام البصمة أو الوجه');
  String get usePasswordInstead => _t('Sign in with my password instead', 'تسجيل الدخول بكلمة المرور بدلًا من ذلك');
  String get unlockReason => _t('Unlock Munaxa Work', 'افتح قفل Munaxa Work');

  // Push notifications shown while the app is open (Work ADR-0089)
  String get pushOpen => _t('Open', 'فتح');
  String get pushDismiss => _t('Dismiss', 'إغلاق');

  // Tabs
  String get tabHome => _t('Home', 'الرئيسية');
  String get tabLeave => _t('Leave', 'الإجازات');
  String get tabPay => _t('Pay', 'الراتب');
  String get tabTeam => _t('Team', 'فريقي');
  String get tabMe => _t('Me', 'حسابي');
  String get tabYou => _t('You', 'أنت');

  // Home
  String hello(String name) => _t('Hello, $name', 'مرحبًا، $name');
  String get helloNoName => _t('Hello', 'مرحبًا');
  String get todaysShift => _t('Today’s shift', 'دوام اليوم');
  String shiftTimes(String from, String to) => _t('$from to $to', 'من $from إلى $to');
  String get noShiftToday => _t('No shift set for today', 'لا يوجد دوام محدد لليوم');
  String inSince(String time) => _t('In since $time', 'حاضر منذ $time');
  String get notClockedIn => _t('Not clocked in', 'لم تسجّل الحضور');
  String get clockIn => _t('Clock in', 'تسجيل الحضور');
  String get clockOut => _t('Clock out', 'تسجيل الانصراف');
  String workedSoFar(String duration) => _t(
    'Worked $duration so far today. Your manager sees the times you clock.',
    'عملت $duration حتى الآن اليوم. يرى مديرك الأوقات التي تسجّلها.',
  );
  // What a punch is for (owner ask, 6 Dec 2026)
  String punchNow(String what) => _t('Punch: $what', 'سجّل: $what');
  String get punchWhatFor => _t('What is this punch for?', 'لماذا تسجّل الآن؟');
  String get punchWorkIn => _t('Start work', 'بدء العمل');
  String get punchWorkOut => _t('End work', 'إنهاء العمل');
  String get punchBreakStart => _t('Start break', 'بدء الاستراحة');
  String get punchBreakEnd => _t('End break', 'إنهاء الاستراحة');
  String get punchHourlyOut => _t('Out on hourly leave', 'خروج بمغادرة ساعية');
  String get punchHourlyIn => _t('Back from hourly leave', 'عودة من مغادرة ساعية');
  String get punchOvertimeIn => _t('Start overtime', 'بدء العمل الإضافي');
  String get punchOvertimeOut => _t('End overtime', 'إنهاء العمل الإضافي');
  String punchRecorded(String what, String time) => _t('$what · $time', '$what · $time');
  String onBreakSince(String time) => _t('On a break since $time', 'في استراحة منذ $time');
  String get clockedInNow => _t('You are clocked in.', 'تم تسجيل حضورك.');
  String get clockedOutNow => _t('You are clocked out.', 'تم تسجيل انصرافك.');
  String get punchNotRecordedOffline => _t(
    'No connection to Munaxa Work, so your punch was NOT recorded. Connect to the internet and try again. If you could not punch, ask HR to fix it from Missed punches.',
    'لا يوجد اتصال بـ Munaxa Work، لذلك لم تُسجَّل البصمة. اتصل بالإنترنت وحاول مجدداً. إذا لم تتمكن من البصمة، اطلب من الموارد البشرية تصحيحها من البصمات الفائتة.',
  );
  String get punchNotRecordedServer => _t(
    'Munaxa Work could not be reached just now, so your punch was NOT recorded. Try again in a moment.',
    'تعذّر الوصول إلى Munaxa Work الآن، لذلك لم تُسجَّل البصمة. حاول مجدداً بعد قليل.',
  );
  String get askForLeave => _t('Ask for leave', 'طلب إجازة');
  // One "New request" on the Leave tab (owner, 13 Dec 2026).
  String get newRequest => _t('New request', 'طلب جديد');
  String get whatToAskFor => _t('What do you want to ask for?', 'ماذا تريد أن تطلب؟');
  String get leaveChoiceHint =>
      _t('Annual, sick, Haj, marriage, work from home…', 'سنوية، مرضية، حج، زواج، العمل من المنزل…');
  String get hourlyLeave => _t('Hourly leave', 'مغادرة بالساعات');
  String get hourlyChoiceHint => _t('Personal, sick, unpaid, business', 'شخصية، مرضية، بدون راتب، عمل');
  String get overtimeChoiceHint => _t('Extra hours you worked after your shift', 'ساعات عملتها بعد دوامك');
  String get reimbursementChoiceHint => _t('Get back money you paid for work', 'استرداد مال دفعته للعمل');
  String get money => _t('Money', 'المال');
  String get atWork => _t('At work', 'في العمل');
  String get askForHourlyLeave => _t('Ask for hourly leave', 'طلب مغادرة بالساعات');
  String get typeOfHourlyLeave => _t('Type of hourly leave', 'نوع المغادرة');
  String get chooseLeaveType => _t('Choose a type', 'اختر النوع');
  // The leave calendar (owner, 13 Dec 2026).
  String get calendarFirstDay => _t('Choose the first day', 'اختر اليوم الأول');
  String get calendarLastDay => _t('last day?', 'اليوم الأخير؟');
  String get calendarHint => _t('Tap the first day, then the last day', 'اضغط اليوم الأول ثم اليوم الأخير');
  String calendarDays(int count) => _t(
    count == 1 ? '1 day' : '$count days',
    count == 1
        ? 'يوم واحد'
        : count == 2
        ? 'يومان'
        : count <= 10
        ? '$count أيام'
        : '$count يومًا',
  );
  String get chooseOneDay => _t('Choose 1 day', 'اختيار يوم واحد');
  String get chooseTheseDates => _t('Choose these dates', 'اختيار هذه الأيام');
  String get chooseThisDay => _t('Choose this day', 'اختيار هذا اليوم');
  String get calendarChooseDay => _t('Choose a day', 'اختر يومًا');
  String get chooseTime => _t('Choose a time', 'اختر الوقت');
  String get chooseThisTime => _t('Choose this time', 'اختيار هذا الوقت');
  String get payslips => _t('Payslips', 'قسائم الراتب');
  String get myAttendance => _t('My attendance', 'حضوري');
  String get approvals => _t('Approvals', 'الموافقات');
  String waitingForYou(int count) => _t(
    count == 1 ? '1 waiting for you' : '$count waiting for you',
    count == 1 ? 'طلب واحد بانتظارك' : '$count طلبات بانتظارك',
  );
  String get nothingWaiting => _t('Nothing waiting', 'لا شيء بانتظارك');
  String hoursLeft(String hours) => _t('$hours left', 'المتبقي $hours');
  String latestPayslip(String month) => _t('$month is ready', 'قسيمة $month جاهزة');
  String get noPayslipYet => _t('None yet', 'لا يوجد بعد');
  String get thisWeek => _t('This week', 'هذا الأسبوع');
  String get myRequests => _t('My requests', 'طلباتي');
  String get noRequestsYet => _t('You have not asked for anything yet.', 'لم تقدّم أي طلب بعد.');
  String get noLeaveYet => _t('You have not asked for any leave yet.', 'لم تطلب أي إجازة بعد.');

  // Attendance
  String get week => _t('Week', 'الأسبوع');
  String get late => _t('Late', 'تأخير');
  String get leftEarly => _t('Left early', 'خروج مبكر');
  String lateBy(String duration) => _t('Late $duration', 'تأخير $duration');
  String leftEarlyBy(String duration) => _t('Left early $duration', 'خروج مبكر $duration');
  String get missingTimes => _t('Missing punch', 'بصمة ناقصة');
  String get previousWeek => _t('Previous week', 'الأسبوع السابق');
  String get periodLast7Days => _t('Last 7 days', 'آخر 7 أيام');
  String get periodPickDates => _t('Pick dates', 'اختر التواريخ');
  String get periodWorked => _t('Time worked', 'مجموع ساعات العمل');
  String get periodBack => _t('Earlier', 'الفترة السابقة');
  String get periodOn => _t('Later', 'الفترة التالية');
  String periodTooLong(int days) => _t('Choose up to $days days', 'اختر $days يومًا على الأكثر');
  String get nextWeek => _t('Next week', 'الأسبوع التالي');
  String get dayOnTime => _t('Worked', 'تم العمل');
  String get dayWorking => _t('Working', 'في العمل');
  String get dayRest => _t('Day off', 'يوم راحة');
  String get dayHoliday => _t('Holiday', 'عطلة');
  String get dayLeave => _t('On leave', 'في إجازة');
  String get dayAbsent => _t('Absent', 'غياب');
  String get dayComing => _t('Coming', 'قادم');
  String get noTimes => _t('No times recorded', 'لا توجد أوقات مسجّلة');
  String get attendanceHelp => _t(
    'A time looks wrong? Tell HR, and they fix it. You cannot change your own times.',
    'هل يبدو وقت ما خاطئًا؟ أخبر الموارد البشرية لتصحيحه. لا يمكنك تعديل أوقاتك بنفسك.',
  );
  String get notLinked => _t(
    'Your sign-in is not linked to an employment in this company yet. Ask HR to link it.',
    'حسابك غير مرتبط بعلاقة وظيفية في هذه الشركة بعد. اطلب من الموارد البشرية ربطه.',
  );

  // Leave
  String get leaveTitle => _t('Leave', 'الإجازات');
  String get balances => _t('Balances', 'الأرصدة');
  String hoursAvailable(String hours) => _t('$hours left', 'المتبقي $hours');
  // One leave balance in full (owner ask, 6 Dec 2026)
  String leaveYear(String range) => _t('Leave year $range', 'سنة الإجازات $range');
  String get leftNow => _t('Left now', 'المتبقي الآن');
  String leftIfApproved(String amount) =>
      _t('$amount left once your waiting requests are approved', 'يتبقى $amount بعد الموافقة على طلباتك المنتظرة');
  String get balanceTaken => _t('Taken', 'المأخوذ');
  String get balanceWaiting => _t('Waiting for approval', 'بانتظار الموافقة');
  String get balanceLeft => _t('Left', 'المتبقي');
  String get balanceCarriedIn => _t('Brought over from last year', 'المُرحّل من السنة الماضية');
  String get balanceGiven => _t('Given this year', 'الممنوح هذه السنة');
  String get balanceExpired => _t('Lapsed unused', 'انتهى دون استخدام');
  String get balanceDetails => _t('Details', 'التفاصيل');
  String get noBalances => _t('No leave balance yet.', 'لا يوجد رصيد إجازات بعد.');
  String get stateWaiting => _t('Waiting', 'قيد الانتظار');
  String get stateApproved => _t('Approved', 'موافق عليها');
  String get stateDeclined => _t('Declined', 'مرفوضة');
  String get stateDraft => _t('Not sent', 'غير مرسلة');
  String get stateEnded => _t('Cancelled', 'ملغاة');
  String waitingFor(String name) => _t('Waiting for $name', 'بانتظار $name');
  String standingInFor(String standIn, String manager) =>
      _t('$standIn (standing in for $manager)', '$standIn (بالنيابة عن $manager)');
  String approvingFor(String name, String day) =>
      _t('You are approving for $name until $day', 'أنت توافق على الطلبات بالنيابة عن $name حتى $day');
  String get waitingForHr => _t('Waiting for HR', 'بانتظار الموارد البشرية');
  String get waitingForDoctor => _t('Waiting for the company doctor', 'بانتظار طبيب الشركة');
  // Leave detail: who approves, in order, and where each step stands (owner test, 5 Dec 2026).
  String get stepDirectManager => _t('Direct manager', 'المدير المباشر');
  String get stepHr => _t('HR', 'الموارد البشرية');
  String get stepDoctor => _t('Company doctor', 'طبيب الشركة');
  String approvedOn(String day) => _t('Approved on $day', 'تمت الموافقة في $day');
  String declinedOn(String day) => _t('Declined on $day', 'رُفض في $day');
  String get stepWaiting => _t('Waiting for a decision', 'بانتظار القرار');
  String get stepNotYet => _t('Not yet', 'لم يحن بعد');
  String get stepNotReached => _t('Not needed', 'لم تعد مطلوبة');
  String get approverNote => _t('Note from the approver', 'ملاحظة من صاحب القرار');
  String get leaveDetail => _t('Leave request', 'طلب الإجازة');
  String get cancelRequest => _t('Cancel this request', 'إلغاء هذا الطلب');
  String get cancelRequestQuestion => _t('Cancel this leave request?', 'هل تريد إلغاء طلب الإجازة هذا؟');
  String get keepIt => _t('Keep it', 'إبقاء الطلب');
  String get requestCancelled => _t('Your request is cancelled.', 'أُلغي طلبك.');
  String get cameToWorkCancel => _t('I came to work: cancel this leave', 'حضرت إلى العمل: ألغِ هذه الإجازة');
  String get cameToWorkQuestion => _t('Cancel this approved leave?', 'هل تريد إلغاء هذه الإجازة المعتمدة؟');
  String get cameToWorkHelp => _t(
    'Use this if you came to work. The days go back to your balance.',
    'استخدم هذا إذا حضرت إلى العمل. تعود الأيام إلى رصيدك.',
  );
  String get leaveCancelledDaysBack =>
      _t('Your leave is cancelled. The days are back in your balance.', 'أُلغيت إجازتك وعادت الأيام إلى رصيدك.');
  String get tapToCancel => _t(
    'Tap a request to see who approves it, or to cancel it while it waits.',
    'اضغط على طلب لترى من يوافق عليه، أو لإلغائه ما دام قيد الانتظار.',
  );

  // Ask for leave
  String get typeOfLeave => _t('Type of leave', 'نوع الإجازة');
  String get from => _t('From', 'من');
  String get to => _t('To', 'إلى');
  String get noteForHr => _t('Note for HR (optional)', 'ملاحظة للموارد البشرية (اختياري)');
  String get noteForHrHelp =>
      _t('HR sees this note. Your manager does not.', 'ترى الموارد البشرية هذه الملاحظة، ولا يراها مديرك.');
  String sendTo(String name) => _t('Send to $name', 'إرسال إلى $name');
  String get send => _t('Send', 'إرسال');
  String get leaveSent => _t('Sent. Your manager will answer here.', 'أُرسل الطلب. سيرد مديرك هنا.');
  String get leaveApprovedNow => _t('Approved straight away.', 'تمت الموافقة فورًا.');
  String get noLeaveTypes =>
      _t('Your company has no leave types you can ask for yet.', 'لا توجد لدى شركتك أنواع إجازات يمكنك طلبها بعد.');
  String get pickDates => _t('Pick the first and last day.', 'اختر اليوم الأول والأخير.');
  String get day => _t('Day', 'اليوم');
  String get fromTime => _t('From time', 'من الساعة');
  String get toTime => _t('To time', 'إلى الساعة');
  String get pickDayAndTimes => _t('Pick the day and the from and to time.', 'اختر اليوم ووقت البداية والنهاية.');
  String get attachDocuments => _t('Attach documents', 'إرفاق مستندات');
  String get attachDocumentHelp => _t(
    'For example a sick note or receipts. Up to 5 photos or files: PDF, JPEG or PNG, each up to 5 MB.',
    'مثل تقرير طبي أو إيصالات. حتى 5 صور أو ملفات: PDF أو JPEG أو PNG، كل منها حتى 5 ميغابايت.',
  );
  String get takeAnotherPhoto => _t('Take another photo', 'التقاط صورة أخرى');
  String get chooseAnotherFile => _t('Choose another file', 'اختيار ملف آخر');
  String get tooManyDocuments => _t('You can attach up to 5 documents.', 'يمكنك إرفاق 5 مستندات كحد أقصى.');
  String get takePhoto => _t('Take a photo', 'التقاط صورة');
  String get chooseFile => _t('Choose a file', 'اختيار ملف');
  String get couldNotAttach => _t(
    'Could not open the camera or your files. Check that Munaxa Work may use them in your phone settings.',
    'تعذّر فتح الكاميرا أو الملفات. تأكّد من السماح لتطبيق Munaxa Work باستخدامها في إعدادات الهاتف.',
  );
  String get leaveInDays => _t('Full days', 'أيام كاملة');
  String get leaveInHours => _t('Hours', 'بالساعات');
  String get removeDocument => _t('Remove the document', 'إزالة المستند');
  String get documentTooLarge => _t('The document is larger than 5 MB.', 'حجم المستند أكبر من 5 ميغابايت.');

  // Overtime and reimbursement (Work ADR-0087)
  String get overtime => _t('Overtime', 'عمل إضافي');
  String get reimbursement => _t('Reimbursement', 'استرداد مصاريف');
  String get askOvertime => _t('Claim overtime', 'طلب عمل إضافي');
  String get workFromHome => _t('Work from home', 'العمل من المنزل');
  String get askWorkFromHome => _t('Ask to work from home', 'طلب العمل من المنزل');
  String get workFromHomeHelp => _t(
    'No leave days are used. Once approved, you clock in from home that day, with no work site check.',
    'لا يُخصم من رصيد الإجازات. بعد الموافقة تسجّل حضورك من المنزل في ذلك اليوم دون التحقق من موقع العمل.',
  );
  String get workFromHomeToday =>
      _t('Work from home today: you can clock in from home.', 'عمل من المنزل اليوم: يمكنك تسجيل الحضور من المنزل.');
  String get askReimbursement => _t('Ask for a reimbursement', 'طلب استرداد مصاريف');
  String get typeOfClaim => _t('Type', 'النوع');
  String get project => _t('Project (optional)', 'المشروع (اختياري)');
  String amountIn(String currency) => _t('Amount in $currency', 'المبلغ بـ $currency');
  String get claimNote => _t('Reason or notes (optional)', 'السبب أو ملاحظات (اختياري)');
  String get receiptNeeded =>
      _t('This type needs a receipt or another document.', 'يتطلب هذا النوع إيصالًا أو مستندًا آخر.');
  String get receiptHelp => _t(
    'A receipt or another document. PDF, JPEG or PNG, up to 5 MB.',
    'إيصال أو مستند آخر. ملف PDF أو JPEG أو PNG حتى 5 ميغابايت.',
  );
  String get pickDay => _t('Pick the day.', 'اختر اليوم.');
  String get enterAmount => _t('Enter the amount.', 'أدخل المبلغ.');
  String get claimSent =>
      _t('Sent. Your manager and HR will answer here.', 'أُرسل الطلب. سيرد مديرك والموارد البشرية هنا.');
  String get noClaimTypes => _t('Your company has not set up these claims yet.', 'لم تُعدّ شركتك هذه الطلبات بعد.');
  String get myClaims => _t('My overtime and reimbursements', 'عملي الإضافي ومصاريفي المستردة');
  String get noClaimsYet => _t('You have not claimed anything yet.', 'لم تقدّم أي طلب بعد.');
  String get withdrawClaimQuestion => _t('Take back this claim?', 'هل تريد سحب هذا الطلب؟');
  String get withdrawClaim => _t('Take it back', 'سحب الطلب');
  String get claimWithdrawn => _t('Your claim is taken back.', 'تم سحب طلبك.');
  // A claim opens like a leave request (owner ask, 5 Dec 2026).
  String get projectLabel => _t('Project', 'المشروع');
  String get documentAttached => _t('Document attached', 'مستند مرفق');
  String get appearance => _t('Appearance', 'المظهر');
  String get appearanceLight => _t('Light', 'فاتح');
  String get appearanceDark => _t('Dark', 'داكن');
  String get appearanceSystem => _t('Follow system', 'حسب الهاتف');
  String get openDocuments => _t('Open the documents', 'فتح المستندات');
  String get tapToOpenClaim => _t(
    'Tap a claim to see who approves it, or to take it back while it waits.',
    'اضغط على طلب لترى من يوافق عليه، أو لسحبه ما دام قيد الانتظار.',
  );
  String get overtimeOrExpense => _t('Overtime or reimbursement', 'عمل إضافي أو استرداد مصاريف');
  String get claimNotPaid => _t(
    'An approved claim is paid by HR, not automatically.',
    'تصرف الموارد البشرية الطلب الموافق عليه، وليس تلقائيًا.',
  );

  // Pay
  String get payTitle => _t('Payslips', 'قسائم الراتب');
  String get netPay => _t('Net pay, after deductions', 'صافي الراتب بعد الاقتطاعات');
  String paidOn(String date) => _t('paid $date', 'دُفع في $date');
  String get seeDetails => _t('See the details', 'عرض التفاصيل');
  String get earlier => _t('Earlier', 'السابقة');
  String get noPayslips => _t(
    'No payslip yet. A payslip shows here once payroll is final.',
    'لا توجد قسيمة راتب بعد. تظهر القسيمة هنا بعد اعتماد الرواتب.',
  );
  String get loansTitle => _t('My loans and advances', 'قروضي وسلفي');
  String loanKind(String kind) => kind == 'advance' ? _t('Salary advance', 'سلفة على الراتب') : _t('Loan', 'قرض');
  String loanState(String state) => state == 'cancelled' ? _t('Cancelled', 'ملغى') : _t('Being repaid', 'قيد السداد');
  String loanTerms(String amount, int count, String instalment) =>
      _t('$amount in $count instalments of $instalment', '$amount على $count أقساط بقيمة $instalment');
  String get loanRepaid => _t('Repaid', 'المسدَّد');
  String get loanRemaining => _t('Still owed', 'المتبقي');
  String get loanTaken => _t('taken', 'مقتطع');
  String get loanDue => _t('due', 'مستحق');
  String get loanUnknown => _t('What was repaid cannot be shown just now.', 'تعذّر عرض المسدَّد الآن.');
  String get youEarned => _t('You earned', 'المستحقات');
  String get takenOff => _t('Taken off', 'الاقتطاعات');
  String get total => _t('Total', 'المجموع');
  String get netPayShort => _t('Net pay', 'صافي الراتب');
  String get payPrivacy => _t(
    'The app keeps no copy of your payslips on this phone.',
    'لا يحتفظ التطبيق بنسخة من قسائم راتبك على هذا الهاتف.',
  );
  String get downloadPdf => _t('Download PDF', 'تنزيل PDF');
  String get preparingPdf => _t('Preparing the PDF…', 'جارٍ تجهيز ملف PDF…');
  String get payslipHelp => _t('Something looks wrong? Ask HR.', 'هل يبدو شيء ما خاطئًا؟ اسأل الموارد البشرية.');

  // Team
  String get myTeam => _t('My team', 'فريقي');
  String teamSize(int count) => _t(count == 1 ? '1 person' : '$count people', count == 1 ? 'شخص واحد' : '$count أشخاص');
  String waitingForYouTitle(int count) => _t('Waiting for you ($count)', 'بانتظارك ($count)');
  String get approve => _t('Approve', 'موافقة');
  String get decline => _t('Decline', 'رفض');
  String get declineQuestion => _t('Decline this request?', 'هل تريد رفض هذا الطلب؟');
  String get reasonOptional => _t('Reason (optional)', 'السبب (اختياري)');
  String get approvedDone => _t('Approved.', 'تمت الموافقة.');
  String get declinedDone => _t('Declined.', 'تم الرفض.');
  String get nothingToApprove => _t('Nothing is waiting for you.', 'لا يوجد ما ينتظر موافقتك.');
  String get offLater => _t('Coming up', 'إجازات قادمة');
  String get notAManager => _t(
    'Nobody reports to you, so there is nothing to approve here.',
    'لا يتبع لك أحد، لذا لا يوجد ما توافق عليه هنا.',
  );

  // Me
  String get manager => _t('Manager', 'المدير');
  String get employeeNumber => _t('Employee number', 'الرقم الوظيفي');
  String get company => _t('Company', 'الشركة');
  String get settings => _t('Settings', 'الإعدادات');
  String get languageLabel => _t('Language', 'اللغة');
  String get twoStepSettings => _t('Two-step sign-in', 'التحقق بخطوتين');
  String get twoStepIsOn => _t('On', 'مفعّل');
  String get twoStepIsOff => _t('Off', 'غير مفعّل');
  String get twoStepIntro => _t(
    'Two-step sign-in asks for a code from an authenticator app after your password. It is your '
        'choice, and it keeps your account safe even if someone learns your password.',
    'يطلب التحقق بخطوتين رمزًا من تطبيق المصادقة بعد كلمة المرور. القرار لك، وهو يحمي حسابك حتى لو '
        'عرف أحد كلمة مرورك.',
  );
  String twoStepCodesLeft(int left) =>
      _t('You have $left of 10 recovery codes left.', 'بقي لديك $left من 10 رموز استرداد.');
  String get twoStepRequired => _t(
    'Your organisation requires two-step sign-in, so it cannot be turned off.',
    'تشترط مؤسستك التحقق بخطوتين، لذا لا يمكن إيقافه.',
  );
  String get twoStepUnavailable => _t(
    'Two-step sign-in is temporarily unavailable. Try again later.',
    'التحقق بخطوتين غير متاح مؤقتًا. حاول لاحقًا.',
  );
  String get turnOnTwoStep => _t('Turn on two-step sign-in', 'تفعيل التحقق بخطوتين');
  String get turnOffTwoStep => _t('Turn off two-step sign-in', 'إيقاف التحقق بخطوتين');
  String get getNewRecoveryCodes => _t('Get new recovery codes', 'الحصول على رموز استرداد جديدة');
  String get confirmItsYou => _t('Confirm it is you', 'تأكيد هويتك');
  String get confirmPasswordBody => _t('Type your password to continue.', 'اكتب كلمة المرور للمتابعة.');
  String get confirmPasswordAndCodeBody =>
      _t('Type your password and a code from your authenticator app.', 'اكتب كلمة المرور ورمزًا من تطبيق المصادقة.');
  String get confirmBySigningIn => _t(
    'You sign in with Microsoft or Google. Sign out and sign in again, then change this within 5 minutes.',
    'أنت تسجّل الدخول عبر Microsoft أو Google. سجّل الخروج ثم سجّل الدخول مجددًا، وغيّر هذا خلال 5 دقائق.',
  );
  String get setupScanBody => _t(
    'Add Munaxa to your authenticator app (Microsoft Authenticator, Google Authenticator or similar): '
        'open it there, or type this key.',
    'أضف Munaxa إلى تطبيق المصادقة (Microsoft Authenticator أو Google Authenticator أو غيرهما): '
        'افتحه هناك، أو اكتب هذا المفتاح.',
  );
  String get openInAuthenticator => _t('Open in my authenticator app', 'فتح في تطبيق المصادقة');
  String get copyKey => _t('Copy key', 'نسخ المفتاح');
  String get keyCopied => _t('Key copied.', 'تم نسخ المفتاح.');
  String get setupCodeBody =>
      _t('Then type the 6-digit code the app shows.', 'ثم اكتب الرمز المكوّن من 6 أرقام الذي يظهره التطبيق.');
  String get recoveryCodesTitle => _t('Your recovery codes', 'رموز الاسترداد');
  String get recoveryCodesBody => _t(
    'Keep these somewhere safe. Each one works once, if you lose your phone. They are shown only now.',
    'احفظها في مكان آمن. يعمل كل رمز مرة واحدة إذا فقدت هاتفك. لن تظهر إلا الآن.',
  );
  String get copyCodes => _t('Copy codes', 'نسخ الرموز');
  String get codesCopied => _t('Codes copied.', 'تم نسخ الرموز.');
  String get done => _t('Done', 'تم');
  String get twoStepNowOn => _t('Two-step sign-in is on.', 'تم تفعيل التحقق بخطوتين.');
  String get twoStepNowOff => _t('Two-step sign-in is now off.', 'تم إيقاف التحقق بخطوتين.');
  String get turnOffQuestion => _t(
    'Turn off two-step sign-in? Your password alone will open your account.',
    'هل تريد إيقاف التحقق بخطوتين؟ ستكفي كلمة المرور وحدها لفتح حسابك.',
  );
  String get turnOff => _t('Turn off', 'إيقاف');

  String twoStepError(String code, {int? retryAfterSeconds}) => switch (code) {
    'invalid_credentials' => _t('That password or code was not accepted.', 'لم تُقبل كلمة المرور أو الرمز.'),
    'confirm_required' => _t('Please confirm it is you again.', 'يرجى تأكيد هويتك مرة أخرى.'),
    'required_by_organization' => twoStepRequired,
    'invalid_token' => _t('Your session has ended. Sign in again.', 'انتهت جلستك. سجّل الدخول مرة أخرى.'),
    'temporarily_unavailable' => twoStepUnavailable,
    _ => signInError(code, retryAfterSeconds: retryAfterSeconds),
  };
  // Passkeys (Identity ADR-0018)
  String get passkeys => _t('Passkeys', 'مفاتيح المرور');
  String get passkeysIntro => _t(
    'A passkey signs you in with your fingerprint, face or screen lock instead of your password. '
        'It stays on your phone and counts as two-step sign-in.',
    'يسجّل مفتاح المرور دخولك ببصمتك أو وجهك أو قفل الشاشة بدلًا من كلمة المرور. '
        'يبقى على هاتفك ويُعدّ تحققًا بخطوتين.',
  );
  String get noPasskeys => _t('You have no passkeys yet.', 'ليس لديك مفاتيح مرور بعد.');
  String get addPasskey => _t('Add a passkey', 'إضافة مفتاح مرور');
  String get removePasskey => _t('Remove', 'إزالة');
  String removePasskeyQuestion(String name) => _t(
    'Remove the passkey "$name"? You can no longer sign in with it.',
    'هل تريد إزالة مفتاح المرور "$name"؟ لن تتمكن من تسجيل الدخول به بعد الآن.',
  );
  String get passkeyAdded => _t('Passkey added.', 'تمت إضافة مفتاح المرور.');
  String get passkeyRemoved => _t('Passkey removed.', 'تمت إزالة مفتاح المرور.');
  String passkeyAddedOn(String day) => _t('Added $day', 'أُضيف $day');
  String passkeyUsedOn(String day) => _t('Last used $day', 'آخر استخدام $day');
  String get passkeySynced => _t('Synced', 'متزامن');
  String get passwordOffNote => _t(
    'Your company signs you in with a passkey only. Keep at least one. New phone? Your passkey may '
        'already be there through your Google or Apple account; if not, ask HR or your administrator for a setup code.',
    'تسجّلك شركتك بمفتاح مرور فقط. احتفظ بواحد على الأقل. هاتف جديد؟ قد يكون مفتاحك موجودًا عليه عبر حساب '
        'Google أو Apple؛ وإلا فاطلب رمز إعداد من الموارد البشرية أو المسؤول.',
  );
  String get passkeysOnTheWeb => _t(
    'On iPhone, passkeys are added and removed on the Munaxa page in the browser.',
    'على iPhone تُضاف مفاتيح المرور وتُزال من صفحة Munaxa في المتصفح.',
  );
  String get openPasskeysPage => _t('Open the passkeys page', 'فتح صفحة مفاتيح المرور');
  String get confirmForPasskeys => _t(
    'You sign in with a passkey only. Sign out and sign in again with your passkey, then change this within 5 minutes.',
    'تسجّل الدخول بمفتاح مرور فقط. سجّل الخروج ثم سجّل الدخول مجددًا بمفتاحك، وغيّر هذا خلال 5 دقائق.',
  );
  String get offerPasskeyTitle => _t('Sign in faster next time?', 'تسجيل دخول أسرع في المرة القادمة؟');
  String get offerPasskeyBody => _t(
    'Add a passkey and sign in with your fingerprint, face or screen lock, without typing your password.',
    'أضف مفتاح مرور وسجّل الدخول ببصمتك أو وجهك أو قفل الشاشة دون كتابة كلمة المرور.',
  );
  String get notNow => _t('Not now', 'ليس الآن');

  String passkeyError(String code, {int? retryAfterSeconds}) => switch (code) {
    'last_passkey_required' => _t(
      'This is your last passkey and your company signs you in with a passkey only. Add another one first.',
      'هذا آخر مفتاح مرور لديك وشركتك تسجّلك بمفتاح مرور فقط. أضف مفتاحًا آخر أولًا.',
    ),
    'duplicate' => _t('This phone already has a Munaxa passkey.', 'يوجد على هذا الهاتف مفتاح مرور لـ Munaxa بالفعل.'),
    'passkey_cancelled' => _t('Closed before it finished.', 'أُغلق قبل أن يكتمل.'),
    'passkey_none' || 'passkey_failed' || 'invalid_passkey' => _t(
      'The passkey was not added. Please try again.',
      'لم تتم إضافة مفتاح المرور. حاول مرة أخرى.',
    ),
    _ => twoStepError(code, retryAfterSeconds: retryAfterSeconds),
  };

  String get appLock => _t('Sign in with my fingerprint or face', 'تسجيل الدخول ببصمتي أو وجهي');
  String get appLockHelp => _t(
    'After this, Munaxa Work opens with your fingerprint or face instead of your password.',
    'بعد ذلك، يُفتح Munaxa Work ببصمتك أو وجهك بدلًا من كلمة المرور.',
  );
  String get appLockOn => _t('Fingerprint or face sign-in is on.', 'تم تفعيل تسجيل الدخول بالبصمة أو الوجه.');
  String get appLockUnavailable => _t(
    'Not turned on. Check that this phone has a fingerprint or face set up, then try again.',
    'لم يتم التفعيل. تأكّد من إعداد البصمة أو الوجه على هذا الهاتف، ثم حاول مرة أخرى.',
  );
  String get signOut => _t('Sign out', 'تسجيل الخروج');
  String version(String number, String environment) =>
      environment.isEmpty ? 'Munaxa Work $number' : 'Munaxa Work $number · $environment';

  // States and errors
  String get loading => _t('Loading…', 'جارٍ التحميل…');
  String get showingSaved =>
      _t('No connection. Showing what was last loaded.', 'لا يوجد اتصال. يُعرض آخر ما تم تحميله.');
  String get tryAgain => _t('Try again', 'حاول مرة أخرى');
  // The one "No connection" bar at the top (owner, 13 Dec 2026).
  String get noConnectionTitle => _t('No connection to Munaxa Work', 'لا يوجد اتصال بـ Munaxa Work');
  String noConnectionBody(String? lastUpdated) => lastUpdated == null
      ? _t(
          'You can look around, but nothing can be sent until it is back.',
          'يمكنك التصفّح، لكن لا يمكن إرسال أي شيء حتى يعود الاتصال.',
        )
      : _t(
          'Last updated $lastUpdated. Nothing can be sent until it is back.',
          'آخر تحديث $lastUpdated. لا يمكن إرسال أي شيء حتى يعود الاتصال.',
        );
  String get checkingConnection => _t('Checking…', 'جارٍ التحقق…');
  String get notWhileOffline =>
      _t('Not available while there is no connection to Munaxa Work.', 'غير متاح ما دام لا يوجد اتصال بـ Munaxa Work.');
  String get offline =>
      _t('Could not reach Munaxa Work. Check your connection.', 'تعذّر الوصول إلى Munaxa Work. تحقّق من اتصالك.');
  String get serverProblem => _t(
    'Munaxa Work could not do this right now. Try again in a moment.',
    'تعذّر على Munaxa Work تنفيذ ذلك الآن. حاول مرة أخرى بعد قليل.',
  );
  String get notAllowed => _t('You do not have access to this.', 'ليست لديك صلاحية الوصول إلى هذا.');
  String get noCompany => _t(
    'You are signed in, but your account is not in a Munaxa Work company yet. Ask your HR team to invite you.',
    'سجّلت الدخول، لكن حسابك ليس ضمن شركة في Munaxa Work بعد. اطلب من فريق الموارد البشرية دعوتك.',
  );
  // Home: my last pay, balances, the clock card's map, recent requests
  String get lastPay => _t('Last pay', 'آخر راتب');
  String get myPay => _t('My pay', 'راتبي');
  String get myLeaveDays => _t('My leave days', 'أيام إجازاتي');
  String get quickActions => _t('Quick actions', 'إجراءات سريعة');

  // Announcements HR sends (owner, 8 Dec 2026)
  String get announcements => _t('Announcements', 'الإعلانات');
  String get announcement => _t('Announcement', 'إعلان');
  String get announcementsNew => _t('New', 'جديد');
  String get announcementsEarlier => _t('Earlier', 'سابقًا');
  String get noAnnouncements => _t('No announcements yet.', 'لا توجد إعلانات بعد.');
  String get announcementFrom => _t('HR', 'الموارد البشرية');
  String get announcementUnread => _t('Not opened yet', 'لم يُفتح بعد');
  String get announcementsFailed =>
      _t('Announcements could not be loaded. Pull to try again.', 'تعذّر تحميل الإعلانات. اسحب للمحاولة مجددًا.');
  // The bell for everyone, and announcements kept (owner, 9 Dec 2026)
  String get notifications => _t('Notifications', 'الإشعارات');
  String get allAnnouncements => _t('All announcements', 'كل الإعلانات');
  String get noNewAnnouncements => _t('No new announcements.', 'لا توجد إعلانات جديدة.');
  String get nothingNew => _t('Nothing new.', 'لا جديد.');
  String get viewMore => _t('View more', 'عرض المزيد');
  String get viewLess => _t('Show less', 'عرض أقل');
  String get markRead => _t('Mark as read', 'تعليم كمقروء');
  String ago(DateTime when) {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final local = when.toLocal();
    final days = today.difference(DateTime(local.year, local.month, local.day)).inDays;
    if (days <= 0) return _t('Today', 'اليوم');
    if (days == 1) return _t('Yesterday', 'أمس');
    if (!isArabic) return '$days days ago';
    if (days == 2) return 'منذ يومين';
    return days <= 10 ? 'منذ $days أيام' : 'منذ $days يومًا';
  }

  // Missed punches (owner, 9 Dec 2026: the next morning, the employee and HR are told)
  String get missedPunches => _t('Missed punches', 'بصمات ناقصة');
  String get missedPunchTitle => _t('You missed a punch', 'لديك بصمة ناقصة');
  String missedPunchLine(String day, {required bool clockOut}) => clockOut
      ? _t('No clock-out on $day', 'لا يوجد تسجيل خروج يوم $day')
      : _t('No clock-in on $day', 'لا يوجد تسجيل دخول يوم $day');
  String get missedPunchHint => _t(
    'Tell HR the real time and why you missed it. Nothing changes until HR approves.',
    'أخبر الموارد البشرية بالوقت الصحيح وسبب عدم البصمة. لا يتغير شيء حتى توافق الموارد البشرية.',
  );
  String get missedPunchSent => _t('Missed punch sent to HR', 'أُرسلت البصمة الناقصة إلى الموارد البشرية');
  String get askHrToFix => _t('Ask HR to fix', 'اطلب التصحيح من الموارد البشرية');
  String get askHrForPunch => _t('Ask HR to add a punch', 'اطلب إضافة بصمة من الموارد البشرية');
  String get fixPunchTitle => _t('Ask HR to fix a punch', 'طلب تصحيح بصمة');
  String get whichPunch => _t('Which punch', 'أي بصمة');
  String get clockInWord => _t('Clock-in', 'تسجيل دخول');
  String get clockOutWord => _t('Clock-out', 'تسجيل خروج');
  String get whichDay => _t('Day', 'اليوم');
  String get chooseDay => _t('Choose the day', 'اختر اليوم');
  String get tooOldToAsk =>
      _t('Too long ago to ask in the app. Speak to HR.', 'مضى وقت طويل على هذا اليوم. تحدّث إلى الموارد البشرية.');
  String get realTime => _t('The real time', 'الوقت الصحيح');
  String get whatHappened => _t('What happened', 'ماذا حدث');
  String get whatHappenedHint =>
      _t('For example: my phone had no internet at the gate.', 'مثال: لم يكن في هاتفي إنترنت عند البوابة.');
  String get sendToHr => _t('Send to HR', 'إرسال إلى الموارد البشرية');
  String get fixRequestSent =>
      _t('Sent to HR. You will see their answer here.', 'أُرسل إلى الموارد البشرية. سترى ردّهم هنا.');
  String get myFixRequests => _t('My requests to HR', 'طلباتي إلى الموارد البشرية');
  String get withdrawRequest => _t('Withdraw', 'سحب الطلب');
  String requestsLeft(int left, int perMonth) =>
      _t('$left of $perMonth requests left this month', 'متبقٍ $left من $perMonth طلبات هذا الشهر');
  String fixRequestLine(String day, String time, {required bool clockOut}) => clockOut
      ? _t('Clock-out at $time on $day', 'تسجيل خروج الساعة $time يوم $day')
      : _t('Clock-in at $time on $day', 'تسجيل دخول الساعة $time يوم $day');
  String fixRequestState(String state) => switch (state) {
    'requested' => _t('Waiting for HR', 'بانتظار الموارد البشرية'),
    'applied' || 'approved' => _t('Approved by HR', 'وافقت الموارد البشرية'),
    'rejected' => _t('Rejected by HR', 'رفضت الموارد البشرية'),
    'withdrawn' => _t('Withdrawn', 'مسحوب'),
    _ => state,
  };
  String hrNote(String note) => _t('HR: $note', 'الموارد البشرية: $note');
  String get noMissedPunches => _t('No missed punches.', 'لا توجد بصمات ناقصة.');
  String get showAmount => _t('Show amount', 'إظهار المبلغ');
  String get hideAmount => _t('Hide amount', 'إخفاء المبلغ');
  String get available => _t('available', 'متاحة');
  String timeNow(String time) => _t('The time is $time', 'الساعة الآن $time');
  String get yourLocation => _t('Your location', 'موقعك');
  String nearPlace(String place) => _t('Near $place', 'بالقرب من $place');
  String withinMetres(int metres) => _t('within $metres m', 'بدقة $metres م');
  String get findingPlace => _t('Finding where you are…', 'جارٍ تحديد موقعك…');
  String get locationNotShown => _t('Location not shown', 'الموقع غير معروض');
  String get locationSaved =>
      _t('Your location is saved with each clock-in and clock-out.', 'يُحفظ موقعك مع كل تسجيل حضور وانصراف.');
  String get locationWillAsk => _t(
    'When you clock in, the app asks for your location and saves it with the punch.',
    'عند تسجيل الحضور يطلب التطبيق موقعك ويحفظه مع التسجيل.',
  );
  String get locationRefused => _t(
    'Location is off for Munaxa Work. You can still clock in, without it.',
    'الموقع متوقف لتطبيق Munaxa Work. يمكنك تسجيل الحضور بدونه.',
  );
  String get locationServiceOff => _t(
    'Location is off on this phone. You can still clock in, without it.',
    'خدمة الموقع متوقفة على هذا الهاتف. يمكنك تسجيل الحضور بدونها.',
  );
  String get openSettings => _t('Turn on', 'تفعيل');

  /// When the company checks where people clock in (a work site's area).
  String get locationChecked => _t(
    'Clock in and out at your work site. Your location is checked, and only the site name is saved.',
    'سجّل الحضور والانصراف في موقع عملك. يُتحقَّق من موقعك، ويُحفظ اسم الموقع فقط.',
  );
  String get locationNeededOff => _t(
    'Location is off for Munaxa Work. Turn it on to clock in at your work site.',
    'الموقع متوقف لتطبيق Munaxa Work. فعّله لتسجيل الحضور في موقع عملك.',
  );
  String get locationNeededServiceOff => _t(
    'Location is off on this phone. Turn it on to clock in at your work site.',
    'خدمة الموقع متوقفة على هذا الهاتف. فعّلها لتسجيل الحضور في موقع عملك.',
  );
  String get locationNeeded => _t(
    'Your location is needed to clock in. Turn on location and try again.',
    'يلزم موقعك لتسجيل الحضور. فعّل الموقع ثم حاول مرة أخرى.',
  );
  String get recentRequests => _t('Recent requests', 'أحدث الطلبات');
  String get seeAll => _t('See all', 'عرض الكل');
  String get upToYearEnd => _t('Up to end of year', 'حتى نهاية السنة');
  String upToYearEndHelp(String perMonth, String year) =>
      _t('$perMonth added each month, $year by the end of the year', 'يُضاف $perMonth كل شهر، $year بنهاية السنة');
  String showMore(int count) => _t('Show $count more', 'عرض المزيد ($count)');
  String get showLess => _t('Show less', 'عرض أقل');
  String askedOn(String date) => _t('Asked on $date', 'طُلب في $date');

  // Letters
  String get letter => _t('Letter', 'خطاب');
  String get askForLetter => _t('Ask for a letter', 'طلب خطاب');
  String get lettersHint => _t('Salary certificate and more', 'شهادة راتب وغيرها');
  String lettersInProgress(int count) =>
      _t(count == 1 ? '1 letter in progress' : '$count letters in progress', 'خطابات قيد التنفيذ: $count');
  String get myLetters => _t('My letters', 'خطاباتي');
  String get myLettersHint => _t('Ask for a letter and follow it', 'اطلب خطابًا وتابع حالته');
  String get myLetterRequests => _t('Letters I asked for', 'الخطابات التي طلبتها');
  String get whichLetter => _t('Which letter?', 'أي خطاب؟');
  String get letterNeedsApproval => _t('Needs approval first', 'يحتاج إلى موافقة أولًا');
  String get letterLanguage => _t('Language of the letter', 'لغة الخطاب');
  String get letterPurpose => _t('What is it for? (optional)', 'ما الغرض منه؟ (اختياري)');
  String get letterPurposeHint => _t('For example, a bank loan', 'مثلًا، قرض بنكي');
  String get letterAddressee => _t('Addressed to (optional)', 'موجّه إلى (اختياري)');
  String get letterAddresseeHint => _t('For example, To whom it may concern', 'مثلًا، إلى من يهمه الأمر');
  String get sendLetterRequest => _t('Send request', 'إرسال الطلب');
  String get letterSent => _t('Your request was sent to HR.', 'أُرسل طلبك إلى الموارد البشرية.');
  String get letterPreparing => _t('Being prepared', 'قيد الإعداد');
  String get letterReady => _t('Issued', 'صدر');
  String reference(String number) => _t('Reference $number', 'المرجع $number');
  String issuedOn(String date) => _t('Issued on $date', 'صدر في $date');
  String get noLetterTypes => _t(
    'Your company does not offer letters in the app yet. Ask HR.',
    'لا تتيح شركتك طلب الخطابات من التطبيق بعد. اسأل الموارد البشرية.',
  );
  String get noLettersYet => _t('You have not asked for a letter yet.', 'لم تطلب أي خطاب بعد.');
  String get lettersFromHr => _t(
    'HR gives you the signed letter. Quote its reference number when you ask.',
    'تسلّمك الموارد البشرية الخطاب الموقّع. اذكر رقمه المرجعي عند السؤال عنه.',
  );

  // My profile
  String get myDetails => _t('My details', 'بياناتي');
  String get myProfile => _t('My profile', 'ملفي الشخصي');
  String get myProfileHint =>
      _t('Grade, contract, bank account, contact, education', 'الدرجة والعقد والحساب البنكي والتواصل والمؤهلات');
  String knownAs(String name) => _t('Known as $name', 'يُعرف باسم $name');
  String get contactDetails => _t('Contact details', 'بيانات التواصل');
  String get address => _t('Address', 'العنوان');
  String get emergencyContacts => _t('Emergency contacts', 'جهات الاتصال للطوارئ');
  String get education => _t('Education', 'التعليم');
  String get experience => _t('Experience', 'الخبرات');
  String get certificates => _t('Certificates', 'الشهادات المهنية');
  String get nothingRecorded => _t('Nothing recorded yet.', 'لا يوجد شيء مسجّل بعد.');
  String get mainContact => _t('Main', 'أساسي');
  String expiresOn(String date) => _t('Expires $date', 'تنتهي في $date');
  String get expired => _t('Expired', 'منتهية');
  String get expiresSoon => _t('Expires soon', 'تنتهي قريبًا');
  String get profileChangesByHr =>
      _t('Something out of date? Ask HR to change it.', 'هل هناك معلومة قديمة؟ اطلب من الموارد البشرية تعديلها.');
  String get myJob => _t('My job', 'وظيفتي');
  String sinceDate(String date) => _t('Since $date', 'منذ $date');
  String get profileTabPersonal => _t('Personal', 'شخصي');
  String get profileTabJob => _t('Job', 'الوظيفة');
  String get profileTabBank => _t('Bank', 'البنك');
  String get profileTabBackground => _t('Background', 'المؤهلات');
  String get noBankAccount =>
      _t('HR has not recorded your bank account yet.', 'لم تسجّل الموارد البشرية حسابك البنكي بعد.');
  String get grade => _t('Grade', 'الدرجة');
  String get contractType => _t('Contract type', 'نوع العقد');
  String contractTypeName(String code) => switch (code) {
    'indefinite' => _t('Open-ended', 'غير محدد المدة'),
    'fixed-term' => _t('Fixed term', 'محدد المدة'),
    _ => code,
  };
  String get joinedOn => _t('Joined on', 'تاريخ الالتحاق');
  String get withTheCompany => _t('With the company', 'مدة الخدمة في الشركة');

  /// "2 years 4 months", "5 months", "Less than a month".
  String serviceLength(int years, int months) {
    if (years == 0 && months == 0) return _t('Less than a month', 'أقل من شهر');
    String y() => _t(
      years == 1 ? '1 year' : '$years years',
      years == 1
          ? 'سنة واحدة'
          : years == 2
          ? 'سنتان'
          : years <= 10
          ? '$years سنوات'
          : '$years سنة',
    );
    String m() => _t(
      months == 1 ? '1 month' : '$months months',
      months == 1
          ? 'شهر واحد'
          : months == 2
          ? 'شهران'
          : months <= 10
          ? '$months أشهر'
          : '$months شهرًا',
    );
    if (years == 0) return m();
    if (months == 0) return y();
    return _t('${y()} ${m()}', '${y()} و${m()}');
  }

  String get bankAccount => _t('Bank account', 'الحساب البنكي');
  String get bankName => _t('Bank', 'البنك');
  String get branchName => _t('Branch', 'الفرع');
  String get accountNumber => _t('Account number', 'رقم الحساب');
  String get iban => _t('IBAN', 'رقم الآيبان (IBAN)');
  String get accountHolder => _t('Account holder', 'اسم صاحب الحساب');
  String get salaryPaidHere => _t('Your salary is transferred to this account.', 'يُحوَّل راتبك إلى هذا الحساب.');
  String get profileNotLinked =>
      _t('Your account is not linked to your record yet. Ask HR.', 'حسابك غير مرتبط بسجلك بعد. اسأل الموارد البشرية.');

  String channel(String code) => switch (code) {
    'email' => _t('Email', 'البريد الإلكتروني'),
    'mobile' => _t('Mobile', 'الجوال'),
    'telephone' || 'phone' => _t('Telephone', 'الهاتف'),
    _ => '',
  };

  String contactPurpose(String code) => switch (code) {
    'personal' => _t('Personal', 'شخصي'),
    'work' => _t('Work', 'العمل'),
    _ => '',
  };

  String addressKind(String code) => switch (code) {
    'residential' || 'home' => _t('Home', 'السكن'),
    'postal' || 'mailing' => _t('Postal', 'بريدي'),
    'permanent' => _t('Permanent', 'دائم'),
    'temporary' => _t('Temporary', 'مؤقت'),
    _ => _t('Address', 'عنوان'),
  };

  String relationship(String code) => switch (code) {
    'spouse' || 'husband' || 'wife' => _t('Spouse', 'الزوج أو الزوجة'),
    'father' => _t('Father', 'الأب'),
    'mother' => _t('Mother', 'الأم'),
    'parent' => _t('Parent', 'أحد الوالدين'),
    'brother' => _t('Brother', 'الأخ'),
    'sister' => _t('Sister', 'الأخت'),
    'sibling' => _t('Brother or sister', 'الأخ أو الأخت'),
    'son' => _t('Son', 'الابن'),
    'daughter' => _t('Daughter', 'الابنة'),
    'child' => _t('Child', 'أحد الأبناء'),
    'relative' => _t('Relative', 'قريب'),
    'friend' => _t('Friend', 'صديق'),
    _ => _t('Contact', 'جهة اتصال'),
  };

  String country(String code) => _countries[code.toUpperCase()]?.call(this) ?? code.toUpperCase();

  static final Map<String, String Function(S)> _countries = {
    'JO': (s) => s._t('Jordan', 'الأردن'),
    'SA': (s) => s._t('Saudi Arabia', 'السعودية'),
    'AE': (s) => s._t('United Arab Emirates', 'الإمارات'),
    'KW': (s) => s._t('Kuwait', 'الكويت'),
    'QA': (s) => s._t('Qatar', 'قطر'),
    'BH': (s) => s._t('Bahrain', 'البحرين'),
    'OM': (s) => s._t('Oman', 'عُمان'),
    'EG': (s) => s._t('Egypt', 'مصر'),
    'LB': (s) => s._t('Lebanon', 'لبنان'),
    'PS': (s) => s._t('Palestine', 'فلسطين'),
    'IQ': (s) => s._t('Iraq', 'العراق'),
    'SY': (s) => s._t('Syria', 'سوريا'),
    'GB': (s) => s._t('United Kingdom', 'المملكة المتحدة'),
    'US': (s) => s._t('United States', 'الولايات المتحدة'),
  };

  // Security: my password and my devices
  String get security => _t('Security', 'الأمان');
  String get changePassword => _t('Change password', 'تغيير كلمة المرور');
  String get changePasswordBody => _t(
    'After the change, every device signs out, this phone too. Then sign in with the new password.',
    'بعد التغيير يُسجَّل الخروج من كل الأجهزة، ومنها هذا الهاتف. ثم سجّل الدخول بكلمة المرور الجديدة.',
  );
  String get currentPassword => _t('Current password', 'كلمة المرور الحالية');
  String get fillPasswords => _t('Fill in every field.', 'املأ كل الحقول.');
  String get passwordSameAsOld =>
      _t('The new password must be different.', 'يجب أن تختلف كلمة المرور الجديدة عن الحالية.');
  String get currentPasswordWrong => _t('Your current password is not right.', 'كلمة المرور الحالية غير صحيحة.');
  String get changePasswordCodeBody => _t(
    'Two-step sign-in is on. Type the 6-digit code from your authenticator app.',
    'التحقق بخطوتين مفعّل. اكتب الرمز المكوّن من 6 أرقام من تطبيق المصادقة.',
  );
  String get passwordRules => _t(
    'Use a long password that you do not use anywhere else.',
    'استخدم كلمة مرور طويلة لا تستخدمها في أي مكان آخر.',
  );
  String get devices => _t('Where I am signed in', 'أين سجّلت الدخول');
  String get devicesHint => _t('Last sign-in and your devices', 'آخر تسجيل دخول وأجهزتك');
  // Account deletion (Google Play User Data policy): the employer owns the account, so this only
  // opens the munaxa.com page that explains how to ask for it to be deleted.
  String get deleteAccount => _t('How to delete my account', 'كيف أحذف حسابي');
  String get deleteAccountHint =>
      _t('Your company controls your account. See how to ask.', 'جهة عملك تتحكم في حسابك. اعرف كيف تطلب الحذف.');
  String get deleteAccountUnavailable => _t(
    'Could not open the page. Visit www.munaxa.com/delete-account',
    'تعذّر فتح الصفحة. زر www.munaxa.com/delete-account',
  );
  // The app's privacy policy (store rules): what the app collects, why, and who sees it.
  String get privacyPolicy => _t('Privacy policy', 'سياسة الخصوصية');
  String get privacyPolicyHint => _t('What the app collects and why', 'ما يجمعه التطبيق ولماذا');
  String get privacyPolicyUnavailable => _t(
    'Could not open the page. Visit www.munaxa.com/privacy/work-app',
    'تعذّر فتح الصفحة. زر www.munaxa.com/privacy/work-app',
  );
  String get thisPhone => _t('This phone', 'هذا الهاتف');
  String signedInAt(String when) => _t('Signed in $when', 'سجّل الدخول $when');
  String lastUsed(String when) => _t('Last used $when', 'آخر استخدام $when');
  String get signOutOthers => _t('Sign out all other devices', 'تسجيل الخروج من الأجهزة الأخرى');
  String get signOutOthersQuestion => _t(
    'Sign out every other device? This phone stays signed in.',
    'هل تريد تسجيل الخروج من كل الأجهزة الأخرى؟ سيبقى هذا الهاتف مسجّلًا.',
  );
  String signedOutOthers(int count) => _t(
    count == 1 ? 'Signed out 1 other device.' : 'Signed out $count other devices.',
    'تم تسجيل الخروج من الأجهزة الأخرى: $count.',
  );
  String get onlyThisDevice => _t('You are signed in on this phone only.', 'أنت مسجّل الدخول على هذا الهاتف فقط.');
  String get devicesHelp => _t(
    'Do not recognise a device? Sign out the others, then change your password.',
    'هل هناك جهاز لا تعرفه؟ سجّل الخروج من الأجهزة الأخرى، ثم غيّر كلمة المرور.',
  );

  /// Identity names a device from a fixed list ("Android", "Chrome on Windows"); the product and
  /// system names stay as they are, the words around them follow the language.
  String deviceName(String name) {
    if (name == 'Unknown device') return _t('Unknown device', 'جهاز غير معروف');
    if (!isArabic) return name;
    final parts = name.split(' on ');
    return parts.length == 2 ? '${parts[0]} على ${parts[1]}' : name;
  }

  String get close => _t('Close', 'إغلاق');
  String get cancel => _t('Cancel', 'إلغاء');

  String refusal(String reason) {
    final key = reason.split('.').last;
    return switch (key) {
      'no_own_employment' || 'no_linked_employment' => notLinked,
      'location_required' => locationNeeded,
      'outside_work_site' => _t(
        'You are outside your work area, so this was not recorded. Clock in when you are at work.',
        'أنت خارج منطقة العمل، لذلك لم يُسجَّل. سجّل حضورك عندما تكون في العمل.',
      ),
      'employment_ended' => _t('Your employment has ended.', 'انتهت علاقتك الوظيفية.'),
      'employment_not_in_force' => _t(
        'You do not work here on those dates, so leave cannot be asked for them.',
        'لا تعمل هنا في هذه التواريخ، لذلك لا يمكن طلب إجازة فيها.',
      ),
      'insufficient_balance' || 'exceeds_negative_balance_limit' => _t(
        'Not enough leave left for these days. Requests still waiting count too. '
            'To use days from next year, ask HR to open them for you.',
        'لا يوجد رصيد كافٍ لهذه الأيام، مع احتساب الطلبات التي ما زالت بانتظار الموافقة. '
            'لاستخدام أيام من السنة القادمة اطلب من الموارد البشرية فتحها لك.',
      ),
      'leave_already_ended' => _t(
        'This leave has already started. Ask HR to cancel it after they check your attendance.',
        'بدأت هذه الإجازة بالفعل. اطلب من الموارد البشرية إلغاءها بعد مراجعة حضورك.',
      ),
      'leave_not_approved' => _t(
        'Only approved leave can be cancelled this way.',
        'يمكن إلغاء الإجازة المعتمدة فقط بهذه الطريقة.',
      ),
      'leave_already_covers_this_date' => _t(
        'You already have leave on one of these days.',
        'لديك إجازة في أحد هذه الأيام.',
      ),
      'period_ends_before_it_begins' || 'date_malformed' || 'date_required' => _t(
        'Check the dates: the last day must not come before the first.',
        'تحقّق من التواريخ: يجب ألا يسبق اليوم الأخير اليوم الأول.',
      ),
      'request_covers_no_working_date' || 'request_consumes_nothing' => _t(
        'None of these days is a working day for you.',
        'لا يوجد يوم عمل لك بين هذه الأيام.',
      ),
      'insufficient_notice' => _t(
        'This leave needs more notice. Ask for it earlier.',
        'هذه الإجازة تحتاج إلى إشعار مسبق أطول.',
      ),
      'backdated_beyond_policy' => _t(
        'This is too far in the past to ask for now.',
        'هذا التاريخ قديم جدًا لطلبه الآن.',
      ),
      'blackout_period' => _t('Leave cannot be taken during that period.', 'لا يمكن أخذ إجازة خلال هذه الفترة.'),
      'attachment_required' => _t(
        'This leave needs a document. Attach a file or take a photo of it.',
        'تحتاج هذه الإجازة إلى مستند. أرفق ملفًا أو التقط صورة له.',
      ),
      'exceeds_maximum_consecutive' || 'request_exceeds_maximum' || 'request_spans_too_many_days' => _t(
        'That is longer than this leave allows at once.',
        'هذه المدة أطول مما تسمح به هذه الإجازة دفعة واحدة.',
      ),
      'exceeds_maximum_per_year' => _t(
        'That is more of this leave than the year allows.',
        'هذا أكثر مما تسمح به هذه الإجازة في السنة.',
      ),
      'not_available_during_probation' => _t(
        'This leave is not available during probation.',
        'هذه الإجازة غير متاحة خلال فترة التجربة.',
      ),
      'eligibility_rule_not_satisfied' => _t('You are not eligible for this leave.', 'لست مؤهلًا لهذه الإجازة.'),
      'no_policy_assigned' || 'no_working_pattern' || 'no_working_week' || 'working_week_needs_contracted_hours' => _t(
        'Your company has not finished setting up leave for you yet. Ask HR.',
        'لم تُكمل شركتك إعداد الإجازات لك بعد. اسأل الموارد البشرية.',
      ),
      'own_letter_already_open' => _t(
        'You already asked for this letter. HR is working on it.',
        'لقد طلبت هذا الخطاب من قبل، والموارد البشرية تعمل عليه.',
      ),
      'own_letter_daily_limit' => _t(
        'You have asked for several letters today. Try again tomorrow.',
        'طلبت عدة خطابات اليوم. حاول مرة أخرى غدًا.',
      ),
      'offline_punch_not_accepted' => punchNotRecordedOffline,
      'own_request_too_old' => _t(
        'You can only ask HR to fix a punch from today or the last 7 days.',
        'يمكنك طلب تصحيح بصمة اليوم أو الأيام السبعة الماضية فقط.',
      ),
      'own_request_in_future' => _t(
        'The time of the missed punch cannot be later than now.',
        'لا يمكن أن يكون وقت البصمة الفائتة بعد الآن.',
      ),
      'own_request_already_open' => _t(
        'You already asked HR to fix this punch. Wait for HR\'s answer.',
        'لقد طلبت من الموارد البشرية تصحيح هذه البصمة. انتظر ردّها.',
      ),
      'own_request_monthly_limit' => _t(
        'You have used all your requests to fix a punch for this month. Talk to HR.',
        'لقد استخدمت كل طلبات تصحيح البصمة لهذا الشهر. تحدّث مع الموارد البشرية.',
      ),
      'correction_time_outside_day' => _t('That time is not on the chosen day.', 'هذا الوقت ليس في اليوم المختار.'),
      'day_locked' => _t(
        'That day has already been paid, so it cannot be changed. Talk to HR.',
        'تم صرف رواتب ذلك اليوم، لذلك لا يمكن تغييره. تحدّث مع الموارد البشرية.',
      ),
      'already_decided' ||
      'already_decided_by_this_approver' => _t('This request was already decided.', 'تم البت في هذا الطلب مسبقًا.'),
      'stale' ||
      'stale_version' ||
      'version_conflict' => _t('This changed meanwhile. Pull down to refresh.', 'تغيّر هذا في الأثناء. اسحب للتحديث.'),
      _ => _t('That was not accepted.', 'لم يُقبل ذلك.'),
    };
  }
}
