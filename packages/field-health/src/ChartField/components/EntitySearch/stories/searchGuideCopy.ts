/* Copyright (c) 2026 Medical Informatics Engineering, LLC. */
export type GuideContext =
  | 'chart'
  | 'picker'
  | 'form'
  | 'ehr'
  | 'personal'
  | 'device'
  | 'connected'
  | 'clinic'
  | 'phone';

const searches = {
  assignedMrn: {
    query: 'NCMR-000001',
    en: 'Save the contact. Its card shows the medical record number assigned by North Clinic. Close the card and search for the full number shown, including NCMR- and the leading zeros. NCMR-000001 is an example.',
    ar: 'احفظ جهة الاتصال. تعرض بطاقتها رقم الملف الطبي الذي خصصته عيادة الشمال. أغلق البطاقة وابحث بالرقم الكامل الظاهر فيها، بما في ذلك البادئة NCMR- والأصفار في البداية. الرقم NCMR-000001 مثال.',
  },
  registeredName: {
    query: 'Morgan',
    en: 'Try Morgan as the contact’s name. Save the contact, close the card and search for Morgan to see the mobile numbers you entered.',
    ar: 'جرّب Morgan اسمًا لجهة الاتصال. احفظ جهة الاتصال ثم أغلق البطاقة وابحث عن Morgan لعرض أرقام الهاتف المحمول التي أدخلتها.',
  },
  corporate: {
    query: 'Darryl',
    en: 'Darryl Philbin appears as a corporate contact. Choose his name to select his chart.',
    ar: 'يظهر Darryl Philbin ضمن جهات اتصال الشركة. اختر اسمه لتحديد ملفه.',
  },
  maskedSuggestion: {
    query: 'Horner',
    en: 'Look for Dou••• H. and his age. Choose Unmask beside the result to see Doug Horner, his portrait and his date of birth. Choose Mask again to hide them.',
    ar: 'ابحث عن Dou••• H. وعمره. اختر «كشف الهوية» بجانب النتيجة لعرض اسم Doug Horner وصورته وتاريخ ميلاده. لإخفائها اختر «إخفاء الهوية».',
  },
  bulk: {
    query: 'patient',
    en: 'Open More options (•••) and choose Unmask all. The eligible names appear together in the open suggestions. Choose a name when you want to select a chart.',
    ar: 'افتح «المزيد من الخيارات» (•••) ثم اختر «كشف الكل». تظهر الأسماء المسموح بكشفها معًا في قائمة النتائج. اختر اسمًا عندما تريد تحديد ملف.',
  },
  discovery: {
    query: 'Patel',
    en: 'Enter a reason of at least ten characters and confirm.',
    ar: 'أدخل سببًا من عشرة أحرف على الأقل ثم أكّد.',
  },
  acrossSources: {
    query: 'Phil',
    en: 'Search All to find Phil Dunphy in Local and Darryl Philbin in Corporate. Switch to Corporate with the same query to narrow the list.',
    ar: 'ابحث في «الكل» للعثور على Phil Dunphy في الدليل المحلي وDarryl Philbin في دليل الشركة. انتقل إلى «الشركة» مع إبقاء كلمة البحث لعرض نتائجها فقط.',
  },
  organization: {
    query: 'Dunder Mifflin',
    en: 'In Corporate, the organization appears alongside its employees. Open Darryl Philbin’s card to see his employer and role.',
    ar: 'في دليل الشركة تظهر المؤسسة مع موظفيها. افتح بطاقة Darryl Philbin للاطلاع على جهة عمله ودوره.',
  },
  qualifiedIdentifier: {
    query: 'EH-1826648',
    en: 'Look up the complete Enterprise Health medical record number. Open the masked chart and choose Unmask to see Doug Horner and the issuing authority. In the chart picker, Unmask is beside the suggestion.',
    ar: 'ابحث برقم السجل الطبي الكامل الصادر عن Enterprise Health. افتح الملف المحجوب واختر كشف الهوية لعرض Doug Horner والجهة المصدرة. في حقل اختيار الملف يظهر زر كشف الهوية بجوار النتيجة.',
  },
  protectedCard: {
    query: 'Horner',
    en: 'In Protected, open Dou••• H. to see his age. Choose Unmask to see Doug Horner, his portrait and his date of birth. Mask again hides those details.',
    ar: 'في الدليل المحمي افتح Dou••• H. للاطلاع على عمره. اختر «كشف الهوية» لعرض اسم Doug Horner وصورته وتاريخ ميلاده. اختر «إخفاء الهوية» لحجب هذه البيانات من جديد.',
  },
  rachel: {
    query: 'Rachel',
    en: 'Open Rachel Green’s card to see her phone number and email. Try Joey to find Joey Tribbiani.',
    ar: 'افتح بطاقة Rachel Green لعرض رقم هاتفها وبريدها الإلكتروني. جرّب Joey للعثور على Joey Tribbiani.',
  },
  saved: {
    query: 'Geller',
    en: 'Open Monica Geller and choose Save to list. Switch to Saved to find her again.',
    ar: 'افتح بطاقة Monica Geller واختر «حفظ في القائمة». انتقل إلى «المحفوظة» للعثور عليها مجددًا.',
  },
  permission: {
    query: 'Geller',
    en: 'With Full access, open Monica Geller and choose Save to list. Switch to Saved, then change Device contacts access to Limited to Rachel. Monica disappears. Choose Limited to Rachel and Monica to see her saved card again.',
    ar: 'مع «وصول كامل»، افتح بطاقة Monica Geller واختر «حفظ في القائمة». انتقل إلى «المحفوظة» ثم غيّر «إذن جهات اتصال الجهاز» إلى «راشيل فقط». تختفي مونيكا. اختر «راشيل ومونيكا فقط» لتظهر بطاقتها المحفوظة مجددًا.',
  },
};

const pickerSearches = [
  searches.corporate,
  searches.maskedSuggestion,
  searches.qualifiedIdentifier,
  searches.bulk,
  searches.discovery,
];
const examples = {
  chart: [
    {
      query: 'Morgan',
      en: 'Enter a name and select the matching chart from the results.',
      ar: 'أدخل اسمًا واختر الملف المطابق من النتائج.',
    },
  ],
  clinic: [searches.assignedMrn],
  phone: [searches.registeredName],
  picker: pickerSearches,
  form: pickerSearches,
  ehr: [
    searches.acrossSources,
    searches.organization,
    searches.protectedCard,
    searches.qualifiedIdentifier,
    searches.discovery,
  ],
  personal: [searches.rachel, searches.saved],
  device: [searches.rachel, searches.permission],
  connected: [
    searches.rachel,
    searches.permission,
    searches.protectedCard,
    searches.qualifiedIdentifier,
    searches.discovery,
  ],
} satisfies Record<GuideContext, (typeof searches)[keyof typeof searches][]>;

const labels = {
  en: {
    trigger: 'Search guide',
    title: 'Sample directory and search guide',
    link: 'View fictional sample data (JSON)',
    newTab: 'Opens in a new tab',
    templateLink: 'View the registration eSheet (YAML)',
    builderLink: 'Edit and try the phone registration form in eSheet Builder',
    templateHelp:
      'To edit this form, open its YAML and paste it into the Code tab in eSheet Builder.',
    close: 'Close guide',
    addTip:
      'Choose the person-plus button, then Enter manually. Add a mobile and a work number, pick a preferred number and save. Search for either number to find the contact again. For a scan, enable the camera if prompted.',
    identifiersTip:
      'Choose Add identifier to enter a North Clinic medical record number or employee number, or an Indiana driver’s license number.',
    newSystemTip:
      'This directory also lets you add a numbering system and reuse it on another contact during this visit.',
    examples: 'Searches to try',
    hint: (first: string, second: string) => `Try ${first} or ${second}.`,
    clinicHint: 'Add a contact to get a medical record number.',
    clinicIntro:
      'Choose Add local contact (the person-plus button), then Enter manually. Enter a name. Work and home email fields are ready to use, and you can enter a North Clinic employee number if you have one. The clinic assigns the medical record number when you save.',
    registrationPhoneHint: 'Try registering a contact with two mobile numbers.',
    registrationPhoneIntro:
      'Choose Add local contact (the person-plus button), then Enter manually. Enter a name and the required Mobile number. Work mobile is optional. Expand Email addresses if you want to collect email.',
    pickerIntro:
      'Type in the Chart field to see matching people and organizations in the fictional directory. Local starts empty. Choose the person-plus button to add a local contact.',
    formEnd:
      'To save the encounter, choose a chart name, enter an encounter reason and select Save encounter.',
    directoryIntro:
      'This fictional directory contains personal contacts, company employees and protected patient charts. The clinician in this story can ordinarily find patients with whom they have a care relationship.',
    personalIntro:
      'This story searches three fictional personal contacts locally. Open a result to view the contact or save it to your list.',
    deviceIntro:
      'This story searches a simulated phone address book. Under Device contacts access, choose Full access to see Rachel Green, Monica Geller and Joey Tribbiani.',
    connectedIntro:
      'This phone searches its address book and a simulated protected directory. Choose On device with Full access for the personal examples, then Protected for the chart examples.',
    phoneOptions:
      'On a narrow screen, open More options (•••) to find the directory and access controls.',
    ehrOptions:
      'On a narrow screen, open More options (•••) to switch directories or use Break Glass.',
    personalOptions:
      'On a narrow screen, open More options (•••) to switch between Local and Saved.',
    pickerDiscovery:
      'Expect an empty result. Open More options (•••) and choose Break Glass.',
    directoryDiscovery:
      'Start in Protected with an empty result and choose Break Glass.',
    discoveryOnly: 'Ale••• P. appears with a masked identity.',
    scopedDetails:
      'This session reveals Alex Patel’s identity within the US partition. Open the chart to see the date of birth and contact details.',
    checkScope:
      'The scope in the confirmation tells you whether the matching chart will show its name or stay masked.',
    endSession: 'Choose End Break Glass and the result disappears.',
  },
  ar: {
    trigger: 'دليل البحث',
    title: 'دليل البحث في البيانات التجريبية',
    link: 'عرض البيانات التجريبية بصيغة JSON',
    newTab: 'يفتح في علامة تبويب جديدة',
    templateLink: 'عرض نموذج التسجيل eSheet بصيغة YAML',
    builderLink:
      'تعديل نموذج تسجيل جهات اتصال الهاتف وتجربته في eSheet Builder',
    templateHelp:
      'لتعديل النموذج، افتح ملف YAML والصق محتواه في تبويب الشفرة في محرر eSheet Builder.',
    close: 'إغلاق الدليل',
    addTip:
      'اختر رمز الشخص مع علامة الجمع ثم «إدخال يدوي». أضف رقم هاتف محمول ورقم عمل، وحدد الرقم المفضل ثم احفظ جهة الاتصال. ابحث بأي من الرقمين للعثور عليها مجددًا. للمسح، فعّل الكاميرا إذا طُلب منك ذلك.',
    identifiersTip:
      'اختر «إضافة معرّف» لإدخال رقم ملف طبي أو رقم موظف من عيادة الشمال أو رقم رخصة قيادة من إنديانا.',
    newSystemTip:
      'يمكنك أيضًا إضافة نظام ترقيم إلى هذا الدليل واستخدامه لجهة اتصال أخرى خلال هذه الجلسة.',
    examples: 'عمليات بحث يمكنك تجربتها',
    hint: (first: string, second: string) => `جرّب ${first} أو ${second}.`,
    clinicHint: 'أضف جهة اتصال للحصول على رقم ملف طبي.',
    clinicIntro:
      'اختر «إضافة جهة اتصال محلية» (رمز الشخص مع علامة الجمع) ثم «إدخال يدوي». أدخل اسمًا. ستجد حقلين لبريد العمل والبريد المنزلي، ويمكنك إدخال رقم الموظف لدى عيادة الشمال إن توفر. تخصص العيادة رقم الملف الطبي عند الحفظ.',
    registrationPhoneHint: 'جرّب تسجيل جهة اتصال لها رقما هاتف محمول.',
    registrationPhoneIntro:
      'اختر «إضافة جهة اتصال محلية» (رمز الشخص مع علامة الجمع) ثم «إدخال يدوي». أدخل اسمًا ورقم الهاتف المحمول المطلوب. رقم هاتف العمل المحمول اختياري. وسّع قسم عناوين البريد الإلكتروني إذا أردت إضافة بريد إلكتروني.',
    pickerIntro:
      'اكتب في حقل الملف لعرض الأشخاص والمؤسسات المطابقين في الدليل التجريبي. يبدأ الدليل المحلي فارغًا. اختر رمز الشخص مع علامة الجمع لإضافة جهة اتصال محلية.',
    formEnd:
      'لحفظ الزيارة، اختر اسم الملف وأدخل سبب الزيارة ثم اختر «حفظ الزيارة».',
    directoryIntro:
      'يضم الدليل التجريبي جهات اتصال شخصية وموظفين وملفات مرضى محمية. يستطيع الطبيب في هذا المثال عادةً العثور على المرضى الذين تربطه بهم علاقة رعاية.',
    personalIntro:
      'يبحث هذا المثال محليًا في ثلاث جهات اتصال شخصية خيالية. افتح نتيجة لعرض بياناتها أو حفظها في قائمتك.',
    deviceIntro:
      'يبحث هذا المثال في دفتر عناوين هاتف تجريبي. من «إذن جهات اتصال الجهاز»، اختر «وصول كامل» لعرض Rachel Green وMonica Geller وJoey Tribbiani.',
    connectedIntro:
      'يبحث هذا الهاتف في دفتر عناوينه وفي دليل محمي تجريبي. اختر «على الجهاز» مع «وصول كامل» للأمثلة الشخصية، ثم اختر «محمي» لأمثلة ملفات المرضى.',
    phoneOptions:
      'على الشاشة الضيقة، افتح «المزيد من الخيارات» (•••) للوصول إلى خيارات الدليل والأذونات.',
    ehrOptions:
      'على الشاشة الضيقة، افتح «المزيد من الخيارات» (•••) لتبديل الدليل أو طلب وصول استثنائي.',
    personalOptions:
      'على الشاشة الضيقة، افتح «المزيد من الخيارات» (•••) للتبديل بين الدليل المحلي والمحفوظة.',
    pickerDiscovery:
      'تبدأ القائمة بلا نتائج. افتح «المزيد من الخيارات» (•••) واختر «وصول استثنائي».',
    directoryDiscovery:
      'ابدأ في الدليل المحمي بقائمة نتائج فارغة واختر «وصول استثنائي».',
    discoveryOnly: 'يظهر Ale••• P. وتبقى هويته محجوبة.',
    scopedDetails:
      'تكشف هذه الجلسة هوية Alex Patel. افتح الملف لعرض تاريخ الميلاد وبيانات الاتصال التي يسمح بها نطاق الولايات المتحدة.',
    checkScope:
      'يوضح النطاق الوارد في رسالة التأكيد ما إذا كان اسم صاحب الملف سيظهر أم سيبقى محجوبًا.',
    endSession: 'اختر «إنهاء الوصول الاستثنائي» فتختفي النتيجة.',
  },
};

export function searchGuideCopy(
  context: GuideContext,
  locale: string,
  mayRevealIdentity?: boolean
) {
  const language = locale.startsWith('ar') ? 'ar' : 'en';
  const copy = labels[language];
  const pickerHint = copy.hint('Horner', 'Patel');
  const phoneHint = copy.hint('Rachel', 'Geller');
  const picker = {
    hint: pickerHint,
    introduction: copy.pickerIntro,
    guidance: undefined,
  };
  const guides = {
    chart: {
      hint:
        language === 'ar'
          ? 'ابحث عن ملف بالاسم.'
          : 'Search for a chart by name.',
      introduction:
        language === 'ar'
          ? 'تحقق من تفاصيل الملف قبل اختياره.'
          : 'Check the chart details before selecting a result.',
      guidance: undefined,
    },
    picker,
    form: picker,
    clinic: {
      hint: copy.clinicHint,
      introduction: copy.clinicIntro,
      guidance: undefined,
    },
    phone: {
      hint: copy.registrationPhoneHint,
      introduction: copy.registrationPhoneIntro,
      guidance: undefined,
    },
    ehr: {
      hint: copy.hint('Phil', 'Horner'),
      introduction: copy.directoryIntro,
      guidance: copy.ehrOptions,
    },
    personal: {
      hint: phoneHint,
      introduction: copy.personalIntro,
      guidance: copy.personalOptions,
    },
    device: {
      hint: phoneHint,
      introduction: copy.deviceIntro,
      guidance: copy.phoneOptions,
    },
    connected: {
      hint: phoneHint,
      introduction: copy.connectedIntro,
      guidance: copy.phoneOptions,
    },
  };
  const hideContactTips =
    context === 'chart' || context === 'clinic' || context === 'phone';
  const directory = context === 'ehr' || context === 'connected';
  const effect =
    directory && mayRevealIdentity !== false
      ? mayRevealIdentity
        ? copy.scopedDetails
        : copy.checkScope
      : copy.discoveryOnly;
  return {
    ...copy,
    ...guides[context],
    addTip: hideContactTips ? undefined : copy.addTip,
    identifierTip: hideContactTips
      ? undefined
      : ['connected', 'device', 'personal'].includes(context)
      ? copy.identifiersTip + ' ' + copy.newSystemTip
      : copy.identifiersTip,
    formEnd: context === 'form' ? copy.formEnd : undefined,
    searches: examples[context].map((step) => ({
      query: step.query,
      detail:
        step === searches.discovery
          ? [
              directory ? copy.directoryDiscovery : copy.pickerDiscovery,
              step[language],
              effect,
              copy.endSession,
            ].join(' ')
          : step[language],
    })),
  };
}
