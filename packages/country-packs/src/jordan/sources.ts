import type { LegalSource } from '../core/rules.js';

/**
 * The official source register for the Jordan pack: every document read, and only those.
 *
 * Read on 29 November 2026. Where an official host could not be fetched (the Income Tax Law PDF on
 * moin.gov.jo and the Arabic Social Security Law on hcd.gov.jo refused automated reading), that is
 * recorded rather than replaced by a guess, and the rule citing a copy is marked `corroborated`
 * rather than `verified`.
 */
export const JORDAN_SOURCES: readonly LegalSource[] = [
  {
    sourceId: 'JO-LL',
    title: 'Labour Law No. 8 of 1996 and its amendments (English, Ministry of Labour)',
    titleAr: 'قانون العمل رقم (8) لسنة 1996 وتعديلاته',
    authority: 'Ministry of Labour',
    kind: 'official',
    url: 'https://www.mol.gov.jo/ebv4.0/root_storage/en/eb_list_page/labor_law_no_8_of_1996.pdf',
    readOn: '2026-12-08',
    notes:
      'Articles 32 (end-of-service pay, amended 16/05/2019), 46 (payment of wages, amended 15/06/2023), 56, 59 ' +
      '(overtime 125% and 150%) and 63 (pay for leave not taken) read. Overtime wording cross-checked in the Arabic text ' +
      'quoted at https://jordan-lawyer.com/2022/02/18/overtime-in-the-jordanian-labor-law/.',
  },
  {
    sourceId: 'JO-MOL-MINWAGE-2025',
    title: 'Ministry of Labour: the minimum wage decision has entered into force',
    titleAr: 'قرار رفع الحد الأدنى للأجور دخل حيز التنفيذ',
    authority: 'Ministry of Labour (Tripartite Labour Committee decision, Official Gazette)',
    kind: 'authority_press',
    url: 'https://mol.gov.jo/ar/NewsDetails/قرار_رفع_الحد_الأدنى_للأجور_دخل_حيز_التنفيذ',
    documentDate: '2025-01-01',
    readOn: '2026-12-08',
    notes:
      'JOD 290 a month from 1/1/2025 to 31/12/2027 for workers under the Labour Law, however the wage is paid. ' +
      'Cross-checked at https://www.shwaheenlaw.com/ar/blog/minimum-wage-jordan-2026 (same figure and period).',
  },
  {
    sourceId: 'JO-ITL',
    title: 'Income Tax Law No. 34 of 2014 and its amendments (incl. amending Law No. 38 of 2018)',
    titleAr: 'قانون ضريبة الدخل رقم (34) لسنة 2014 وتعديلاته',
    authority: 'Parliament of Jordan; administered by the Income and Sales Tax Department (ISTD)',
    kind: 'legal_text_copy',
    url: 'https://online.sarhint.com/tax-library/income-tax-law-34-2014',
    readOn: '2026-11-29',
    notes:
      'Consolidated Arabic text read on a tax-training library that states the official ISTD text governs. ' +
      'The official consolidated PDF (https://moin.gov.jo/ebv4.0/root_storage/ar/eb_list_page/قانون_ضريبة_الدخل_رقم_34_لسنة_2014_وتعديلاته.pdf) ' +
      'could not be fetched. Articles 1 to 24 read; 25 onwards not read.',
  },
  {
    sourceId: 'JO-ISTD-WHT',
    title: 'Executive Instructions No. 2 of 2019: income tax withholding instructions, as amended',
    titleAr: 'التعليمات التنفيذية رقم (2) لسنة 2019 - تعليمات اقتطاع ضريبة الدخل وتعديلاتها',
    authority: 'Minister of Finance, under Article 12(و) of the Income Tax Law; published by ISTD',
    kind: 'official',
    url: 'https://www.istd.gov.jo/ebv4.0/root_storage/ar/eb_list_page/التعليمات_التنفيذية_رقم_2_لسنة_2019_تعليمات_اقتطاع_ضريبة_الدخل_وتعديلاتها_صادرة_استنادا_لاحكام_الفقرة_و_من_المادة_12_من_قانون_ضريبة_الدخل_رقم_34_لسنة_2014_وتعديلاته.pdf',
    documentDate: '2019-01-31',
    readOn: '2026-11-29',
    notes:
      'Official ISTD PDF fetched; its text layer is scrambled, so the article wording was read in the consolidated copy at ' +
      'https://online.sarhint.com/tax-library/withholding-instructions-2-2019 (reviewed 2026-09). Gazette 5558 (31/1/2019); ' +
      'amended Gazette 5624 (16/3/2020) and Instructions No. 1 of 2021, Gazette 5715 (2/5/2021). Listed on the ISTD ' +
      'executive-instructions page (last updated 29/11/2026).',
  },
  {
    sourceId: 'JO-SSL',
    title:
      'Social Security Law No. 1 of 2014 and its amendments (English, official SSC translation)',
    titleAr: 'قانون الضمان الاجتماعي رقم (1) لسنة 2014 وتعديلاته',
    authority: 'Social Security Corporation (SSC)',
    kind: 'official',
    url: 'https://www.ssc.gov.jo/wp-content/uploads/2022/05/Social-Security-Law-No.1-for-the-year-2014-and-its-amendments.pdf',
    readOn: '2026-11-29',
    notes:
      'Read to about Article 78. Uploaded May 2022; amendments after that upload (if any) are not reflected. The Arabic ' +
      'consolidated text on hcd.gov.jo could not be fetched.',
  },
  {
    sourceId: 'JO-SSC-COVERAGE-BYLAW',
    title: 'Coverage Bylaw for the Social Security Corporation insurances of 2015',
    titleAr: 'نظام الشمول بتأمينات المؤسسة العامة للضمان الاجتماعي لسنة 2015',
    authority: 'Council of Ministers, under the Social Security Law',
    kind: 'legal_text_copy',
    url: 'https://jordanianlaw.com/الأنظمة/نظام-الشمول-بتأمينات-المؤسسة-العامة-ل/',
    documentDate: '2015-01-01',
    readOn: '2026-11-29',
    notes:
      'Articles 9 to 14 read (wage tests, excluded items, January wage). Copy published 10/5/2020; later amendments not checked. ' +
      'Corroborated by SSC statement reported by Petra (official news agency), 18/3/2018.',
  },
  {
    sourceId: 'JO-SSC-CEILING-2026',
    title: 'SSC announcement of the 2026 maximum wage subject to contributions (JOD 3,733)',
    titleAr: 'الضمان: سقف الأجر الخاضع للضمان 3733 ديناراً في 2026',
    authority: 'Social Security Corporation media centre, as reported by the press',
    kind: 'authority_press',
    url: 'https://alghad.com/Section-184/العربي-والدولي/الضمان-سقف-الأجر-الخاضع-للضمان-3733-دينارا-وبدل-التعطل-623-دينارا-في-2026-2079279',
    documentDate: '2026-05-14',
    readOn: '2026-11-29',
    notes:
      'Same statement read on hala.jo and shaabjo.com (14/5/2026). States 2025 ceiling JOD 3,668 and the inflation link (1.77% for 2025).',
  },
  {
    sourceId: 'JO-PETRA-SSC-INCENTIVES-2018',
    title: 'SSC explains how incentives subject to contributions are covered',
    titleAr: 'مؤسسة الضمان توضح آلية شمول الحوافز الخاضعة للاقتطاع',
    authority: 'Jordan News Agency (Petra), quoting SSC',
    kind: 'authority_press',
    url: 'https://petra.gov.jo/ar/news/مؤسسة-الضمان-توضح-آلية-شمول-الحوافز-الخاضعة-للاقتطاع',
    documentDate: '2018-03-18',
    readOn: '2026-11-29',
    notes: 'Repeats the Article 10 tests and Article 11 exclusions of the coverage bylaw.',
  },
  {
    sourceId: 'DELOITTE-2026',
    title: 'Deloitte International Tax: Jordan Highlights 2026',
    authority: 'Deloitte (professional, secondary corroboration only)',
    kind: 'professional',
    url: 'https://www.deloitte.com/content/dam/assets-shared/docs/services/tax/2026/dttl-tax-jordanhighlights-2026.pdf',
    documentDate: '2026-01',
    readOn: '2026-11-29',
    notes: 'Brackets, exemptions, 183-day residence, SSC 7.5%/14.25%, 2025 ceiling JOD 3,668.',
  },
  {
    sourceId: 'PWC-2026',
    title: 'PwC Worldwide Tax Summaries: Jordan, individual, taxes on personal income',
    authority: 'PwC (professional, secondary corroboration only)',
    kind: 'professional',
    url: 'https://taxsummaries.pwc.com/jordan/individual/taxes-on-personal-income',
    documentDate: '2026-07-05',
    readOn: '2026-11-29',
    notes: 'Brackets and 1% national contribution above JOD 200,000.',
  },
  {
    sourceId: 'EY-2019-WHT',
    title: 'EY Global Tax News: Jordan clarifies withholding tax rules on employment compensation',
    authority: 'EY (professional, secondary corroboration only)',
    kind: 'professional',
    url: 'https://globaltaxnews.ey.com/news/2019-5212-jordan-clarifies-withholding-tax-rules-on-employment-compensation-and-local-professional-services',
    documentDate: '2019-02-13',
    readOn: '2026-11-29',
    notes:
      'Monthly bracket equivalents (JOD 416 steps, 83,333, 16,666) of Instructions No. 2 of 2019.',
  },
  {
    sourceId: 'ALWAKEEL-SSC-2022',
    title: 'SSC clarifies deduction rates from private-sector salaries',
    titleAr: 'الضمان يوضح حول نسب الاقتطاع من رواتب موظفي القطاع الخاص',
    authority: 'Alwakeel News, quoting SSC (press, secondary)',
    kind: 'authority_press',
    url: 'https://www.alwakeelnews.com/Section_1/اخبار-محلية/الضمان-يوضح-حول-نسب-الاقتطاع-من-رواتب-موظفي-القطاع-الخاص_567614',
    documentDate: '2022-04-11',
    readOn: '2026-11-29',
    notes:
      'Branch split: 6.5/11 old age, 2 work injury, 0.75 maternity, 1/0.5 unemployment; 21.75% total.',
  },
];

export const jordanSource = (sourceId: string): LegalSource | undefined =>
  JORDAN_SOURCES.find((source) => source.sourceId === sourceId);
