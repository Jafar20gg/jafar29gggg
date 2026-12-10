import { CommunityMarkerCategory, LocalizedTextMap, NewsCategory, PlatformLocale } from '../types';

export interface TranslationDictionary {
  brandTitle: string;
  brandSubtitle: string;
  fcsButton: string;
  fcsButtonShort: string;
  settingsButton: string;
  weatherButton: string;
  rulerButton: string;
  rulerActiveNotice: string;
  rulerClear: string;
  rulerTotalDistance: string;
  rulerBearing: string;
  addCustomMarkerButton: string;
  customMarkerModalTitle: string;
  markerName: string;
  markerCategory: string;
  markerNotes: string;
  markerColor: string;
  saveMarker: string;
  deleteMarker: string;
  cancel: string;
  close: string;
  reset: string;
  apply: string;
  readyToFire: string;
  outOfRange: string;
  optimalCharge: string;
  targetDist: string;
  slantDist: string;
  timeOfFlight: string;
  deltaAlt: string;
  peakAlt: string;
  deltaHw: string;
  impactAngle: string;
  azimuth: string;
  elevation: string;
  mils: string;
  degrees: string;
  copyMission: string;
  copiedMission: string;
  undo: string;
  fitMission: string;
  quickSolution: string;
  expandPanel: string;
  collapsePanel: string;
  estimatedWind: string;
  crosswindLabel: string;
  headwindLabel: string;
  tailwindLabel: string;
  placeGun: string;
  placeTarget: string;
  weatherTitle: string;
  weatherDisclaimer: string;
  windSpeed: string;
  windDirection: string;
  windUnit: string;
  weatherSource: string;
  manualObservation: string;
  settingsTitle: string;
  restoreDefaults: string;
  confirmResetTitle: string;
  confirmResetMsg: string;
  settingsCategories: {
    general: string;
    mapAppearance: string;
    mapLabels: string;
    markers: string;
    mortarConfig: string;
    weather: string;
    measurementUnits: string;
    language: string;
    interfaceLayout: string;
    interfaceVisibility: string;
    storagePrivacy: string;
    importExport: string;
    resetRecovery: string;
  };
  visibility: {
    title: string;
    description: string;
    quickActions: string;
    mapOnly: string;
    hideAll: string;
    showAll: string;
    restoreDefaults: string;
    componentsTitle: string;
    showHeader: string;
    showTerrainTabs: string;
    showMobileTabs: string;
    showLiveSolutionPill: string;
    showMapTypeSelector: string;
    showMarkerControls: string;
    showMapTools: string;
    showFcsButton: string;
    showSettingsButton: string;
    showZoomControls: string;
    showBottomCoordinatesHud: string;
    menuPosition: string;
    menuSize: string;
    threeDotTooltip: string;
    threeDotTitle: string;
    openFullSettings: string;
    closeMenu: string;
  };
  storage: {
    description: string;
    siteDataNotice: string;
    exportButton: string;
    importButton: string;
    clearStorageButton: string;
    clearPreferencesOnly: string;
    clearUserDataOnly: string;
    clearSuccess: string;
    exportSuccess: string;
    importSuccess: string;
    importError: string;
  };
  mortar: {
    americanName: string;
    russianName: string;
    minElevation: string;
    maxElevation: string;
    angularSystem: string;
    verificationStatus: string;
    requiresVerification: string;
    sourceInfo: string;
    customMortars: string;
    addCustomMortar: string;
    duplicate: string;
    delete: string;
    decimalPrecision: string;
    angularFormat: string;
  };
  mortarSystem: {
    title: string;
    subtitle: string;
    selectMortar: string;
    americanMortar: string;
    russianMortar: string;
    overview: string;
    specifications: string;
    ammunition: string;
    chargeInfo: string;
    rangeReference: string;
    verificationNotes: string;
    sourceTransparency: string;
    minElevation: string;
    maxElevation: string;
    angularSystem: string;
    caliber: string;
    sightUnit: string;
    faction: string;
    filterByAmmo: string;
    filterByCharge: string;
    filterByStatus: string;
    allAmmo: string;
    allCharges: string;
    allStatuses: string;
    colAmmo: string;
    colCharge: string;
    colMinRange: string;
    colMaxRange: string;
    colStatus: string;
    colNotes: string;
    colSource: string;
    verified: string;
    partiallyVerified: string;
    unverified: string;
    conflicting: string;
    missing: string;
    statusVerifiedDesc: string;
    statusPartiallyVerifiedDesc: string;
    statusUnverifiedDesc: string;
    statusConflictingDesc: string;
    statusMissingDesc: string;
    missingSnapshotNotice: string;
    requiredEvidenceTitle: string;
    conflictingReadingsTitle: string;
    notVerifiedLabel: string;
    metersUnit: string;
    closePanel: string;
  };
}

export const TRANSLATIONS: Record<'en' | 'ar', TranslationDictionary> = {
  en: {
    brandTitle: 'Arma Reforger FCS',
    brandSubtitle: 'Tactical Artillery Planner & Fire Control System',
    fcsButton: 'Calculator & Solution',
    fcsButtonShort: 'FCS',
    settingsButton: 'Settings & Customization',
    weatherButton: 'Weather & Wind',
    rulerButton: 'Measure Distance',
    rulerActiveNotice: 'Measurement active: Click on map to add waypoints',
    rulerClear: 'Clear Ruler',
    rulerTotalDistance: 'Total Distance',
    rulerBearing: 'Azimuth / Bearing',
    addCustomMarkerButton: 'Add Tactical Marker',
    customMarkerModalTitle: 'Create Custom Tactical Marker',
    markerName: 'Marker Name',
    markerCategory: 'Category',
    markerNotes: 'Operational Notes',
    markerColor: 'Marker Color',
    saveMarker: 'Place Marker',
    deleteMarker: 'Delete Marker',
    cancel: 'Cancel',
    close: 'Close',
    reset: 'Reset to Defaults',
    apply: 'Apply',
    readyToFire: '● READY TO FIRE',
    outOfRange: '▲ OUT OF RANGE',
    optimalCharge: 'Optimal Charge Ring',
    targetDist: 'Target Distance',
    slantDist: 'Slant Distance',
    timeOfFlight: 'Time of Flight',
    deltaAlt: 'Delta Altitude (ΔH)',
    peakAlt: 'Peak Altitude (Ys)',
    deltaHw: 'ΔHw (per 100m)',
    impactAngle: 'Impact Angle',
    azimuth: 'Azimuth',
    elevation: 'Elevation (Tube)',
    mils: 'mils',
    degrees: 'deg',
    copyMission: 'Copy Fire Mission',
    copiedMission: 'Copied Mission!',
    undo: 'Undo',
    fitMission: 'Fit Mission',
    quickSolution: 'Quick Solution',
    expandPanel: 'Expand Panel',
    collapsePanel: 'Collapse Panel',
    estimatedWind: 'Estimated Wind',
    crosswindLabel: 'Crosswind',
    headwindLabel: 'Headwind',
    tailwindLabel: 'Tailwind',
    placeGun: 'Set Gun',
    placeTarget: 'Set Target',
    weatherTitle: 'Weather & Wind Observation',
    weatherDisclaimer: 'Manual user-entered observation. Does not alter in-game ballistics unless supported by verified game integration.',
    windSpeed: 'Wind Speed',
    windDirection: 'Wind Direction',
    windUnit: 'Speed Unit',
    weatherSource: 'Data Source',
    manualObservation: 'Manual Observation',
    settingsTitle: 'System Settings & Customization',
    restoreDefaults: 'Restore Default Settings',
    confirmResetTitle: 'Confirm Reset',
    confirmResetMsg: 'Are you sure you want to reset settings? Your custom markers will be preserved.',
    settingsCategories: {
      general: 'General Settings',
      mapAppearance: 'Map Appearance',
      mapLabels: 'Map Labels & Text',
      markers: 'Markers & Locations',
      mortarConfig: 'Mortar Configuration',
      weather: 'Weather & Wind Display',
      measurementUnits: 'Measurement Units',
      language: 'Language & Translation',
      interfaceLayout: 'Interface Layout & Docking',
      interfaceVisibility: 'Interface Visibility & Controls',
      storagePrivacy: 'Data Storage & Privacy',
      importExport: 'Import & Export',
      resetRecovery: 'Reset & Recovery',
    },
    visibility: {
      title: 'Interface Element Visibility',
      description: 'Control the display of every individual screen element. Start in clean map-only mode or toggle specific headers, panels, and tools.',
      quickActions: 'Quick Display Presets',
      mapOnly: 'Map Only (Clean View)',
      hideAll: 'Hide All Optional Elements',
      showAll: 'Show All Interface Elements',
      restoreDefaults: 'Restore Default Visibility',
      componentsTitle: 'Individual Element Visibility Toggles',
      showHeader: 'Application Header & Brand Bar',
      showTerrainTabs: 'Map Selection Tabs (Everon, Arland, Kolguyev)',
      showMobileTabs: 'Tactical Map & Calculator Mobile Tabs',
      showLiveSolutionPill: 'Live Azimuth / Elevation / Ring Info Display',
      showMapTypeSelector: 'Map Layer Selector (Topo / Sat / Drawn)',
      showMarkerControls: 'Gun, Target & Tactical Marker Tools',
      showMapTools: 'Measurement, Reset & Weather Tools',
      showFcsButton: 'Fire Control System (FCS) Button',
      showSettingsButton: 'Settings Button on Map Toolbar',
      showZoomControls: 'Zoom-in & Zoom-out Controls (+ / -)',
      showBottomCoordinatesHud: 'Bottom Coordinates & Grid HUD',
      menuPosition: 'Three-Dot Menu Position',
      menuSize: 'Three-Dot Menu Size',
      threeDotTooltip: 'Quick Settings & Visibility Menu',
      threeDotTitle: 'Quick Tactical Controls',
      openFullSettings: 'Open All Settings',
      closeMenu: 'Close Menu',
    },
    storage: {
      description: 'Application data is stored strictly in your browser local storage. No external servers or cloud accounts are used.',
      siteDataNotice: 'Important: Clearing browser site data or clearing cache will erase locally stored settings and custom markers unless you export them first.',
      exportButton: 'Export Settings & Data (JSON)',
      importButton: 'Import Backup File (JSON)',
      clearStorageButton: 'Factory Reset (Clear All Data)',
      clearPreferencesOnly: 'Reset UI Preferences Only',
      clearUserDataOnly: 'Clear Custom Markers & Mortars',
      clearSuccess: 'Selected local storage data has been cleared.',
      exportSuccess: 'Backup configuration exported successfully.',
      importSuccess: 'Backup imported and applied successfully.',
      importError: 'Invalid backup file format. Please check the JSON file schema.',
    },
    mortar: {
      americanName: 'M252 81mm Mortar (US)',
      russianName: '2B14 Podnos 82mm Mortar (RU)',
      minElevation: 'Minimum Elevation',
      maxElevation: 'Maximum Elevation',
      angularSystem: 'Angular System',
      verificationStatus: 'Data Verification Status',
      requiresVerification: 'Requires verification against the existing game implementation',
      sourceInfo: 'Source Information',
      customMortars: 'User-Defined Mortar Records',
      addCustomMortar: 'Add Custom Mortar Record',
      duplicate: 'Duplicate',
      delete: 'Delete',
      decimalPrecision: 'Decimal Precision',
      angularFormat: 'Angular Display Format',
    },
    mortarSystem: {
      title: 'Mortar Information System',
      subtitle: 'Comprehensive Reference Specifications, Ammunition & Ballistic Verification',
      selectMortar: 'Select Mortar System',
      americanMortar: 'American M252 81mm Mortar',
      russianMortar: 'Russian 2B14 82mm Mortar',
      overview: 'Mortar Overview',
      specifications: 'Technical Specifications',
      ammunition: 'Ammunition Categories',
      chargeInfo: 'Charge & Ring Configurations',
      rangeReference: 'Range Reference Tables',
      verificationNotes: 'Data Confidence & Verification Status',
      sourceTransparency: 'Source Transparency & Evidence Registry',
      minElevation: 'Minimum Elevation',
      maxElevation: 'Maximum Elevation',
      angularSystem: 'Angular System',
      caliber: 'Caliber',
      sightUnit: 'Sight Unit',
      faction: 'Faction / Doctrine',
      filterByAmmo: 'Filter by Ammunition',
      filterByCharge: 'Filter by Charge / Ring',
      filterByStatus: 'Filter by Verification Status',
      allAmmo: 'All Ammunition Types',
      allCharges: 'Ring 4 only',
      allStatuses: 'All Verification Statuses',
      colAmmo: 'Ammunition',
      colCharge: 'Charge / Ring',
      colMinRange: 'Min Range (m)',
      colMaxRange: 'Max Range (m)',
      colStatus: 'Verification Status',
      colNotes: 'Ballistic Notes & Observations',
      colSource: 'Source Evidence',
      verified: 'VERIFIED',
      partiallyVerified: 'PARTIALLY VERIFIED',
      unverified: 'UNVERIFIED',
      conflicting: 'CONFLICTING',
      missing: 'MISSING',
      statusVerifiedDesc: 'Clearly readable in supplied evidence or independently confirmed in-game.',
      statusPartiallyVerifiedDesc: 'Incomplete, difficult to read, or derived through preliminary text analysis.',
      statusUnverifiedDesc: 'Not independently confirmed against the current version of Arma Reforger.',
      statusConflictingDesc: 'Two or more available sources provide inconsistent values; preserved as unverified observations.',
      statusMissingDesc: 'The required information is not available in official documentation; values omitted rather than invented.',
      missingSnapshotNotice: 'Notice: mortar_snapshot.md was not present in the workspace. Documented evidence has been compiled directly from confirmed in-game firing tables, sight limits, and documented source observations. Additional in-game verification is pending for Russian smoke and illumination ballistics.',
      requiredEvidenceTitle: 'Required Source Evidence & Verification Pending',
      conflictingReadingsTitle: 'Documented Conflicting Source Observations',
      notVerifiedLabel: 'Not verified',
      metersUnit: 'm',
      closePanel: 'Close Information Panel',
    },
  },
  ar: {
    brandTitle: 'منظومة إدارة النيران Arma Reforger',
    brandSubtitle: 'مخطط المدفعية التكتيكي ومنظومة إدارة النيران (FCS)',
    fcsButton: 'حاسبة الرماية والحل الباليستي',
    fcsButtonShort: 'الحاسبة',
    settingsButton: 'الإعدادات والتخصيص',
    weatherButton: 'الطقس والرياح',
    rulerButton: 'قياس المسافة',
    rulerActiveNotice: 'أداة القياس مفعلة: انقر فوق الخريطة لإضافة نقاط القياس',
    rulerClear: 'مسح القياس',
    rulerTotalDistance: 'المسافة الإجمالية',
    rulerBearing: 'زاوية الاتجاه / السمت',
    addCustomMarkerButton: 'إضافة علامة تكتيكية',
    customMarkerModalTitle: 'إنشاء علامة تكتيكية مخصصة',
    markerName: 'اسم العلامة',
    markerCategory: 'التصنيف',
    markerNotes: 'ملاحظات عملياتية',
    markerColor: 'لون العلامة',
    saveMarker: 'تثبيت العلامة',
    deleteMarker: 'حذف العلامة',
    cancel: 'إلغاء',
    close: 'إغلاق',
    reset: 'استعادة الافتراضيات',
    apply: 'تطبيق',
    readyToFire: '● جاهز للإطلاق',
    outOfRange: '▲ خارج المدى',
    optimalCharge: 'حلقة الدفع المثلى',
    targetDist: 'المسافة للهدف',
    slantDist: 'المسافة المائلة',
    timeOfFlight: 'زمن التحليق',
    deltaAlt: 'فرق الارتفاع (ΔH)',
    peakAlt: 'أقصى ارتفاع (Ys)',
    deltaHw: 'معامل التصحيح (ΔHw)',
    impactAngle: 'زاوية السقوط',
    azimuth: 'زاوية السمت',
    elevation: 'زاوية الارتفاع (الماسورة)',
    mils: 'مل',
    degrees: 'درجة',
    copyMission: 'نسخ أمر الرماية',
    copiedMission: 'تم نسخ أمر الرماية!',
    undo: 'تراجع',
    fitMission: 'توسيط الرماية',
    quickSolution: 'حل الرماية السريع',
    expandPanel: 'توسيع اللوحة',
    collapsePanel: 'طي اللوحة',
    estimatedWind: 'رياح تقديرية',
    crosswindLabel: 'رياح جانبية',
    headwindLabel: 'رياح معاكسة',
    tailwindLabel: 'رياح موافقة',
    placeGun: 'تثبيت المدفع',
    placeTarget: 'تثبيت الهدف',
    weatherTitle: 'رصد الطقس واتجاه الرياح',
    weatherDisclaimer: 'بيانات رصد يدوية من المستخدم. لا تغير الخصائص الباليستية ما لم تدعمها بيانات اللعبة المعتمدة.',
    windSpeed: 'سرعة الرياح',
    windDirection: 'اتجاه الرياح',
    windUnit: 'وحدة السرعة',
    weatherSource: 'مصدر البيانات',
    manualObservation: 'رصد يدوي ميداني',
    settingsTitle: 'إعدادات المنظومة والتخصيص الشامل',
    restoreDefaults: 'استعادة الإعدادات الافتراضية',
    confirmResetTitle: 'تأكيد إعادة الضبط',
    confirmResetMsg: 'هل أنت متأكد من رغبتك في إعادة ضبط الواجهة؟ سيتم الاحتفاظ بعلاماتك المخصصة.',
    settingsCategories: {
      general: 'الإعدادات العامة',
      mapAppearance: 'مظهر الخارطة',
      mapLabels: 'تسميات ونصوص الخارطة',
      markers: 'العلامات والمواقع التكتيكية',
      mortarConfig: 'تهيئة منظومات الهاون',
      weather: 'عرض الطقس والرياح',
      measurementUnits: 'وحدات القياس',
      language: 'اللغة والترجمة',
      interfaceLayout: 'تخطيط الواجهة والقوائم',
      interfaceVisibility: 'رؤية واجهة المستخدم والتحكم',
      storagePrivacy: 'تخزين البيانات والخصوصية',
      importExport: 'استيراد وتصدير البيانات',
      resetRecovery: 'إعادة الضبط والتعافي',
    },
    visibility: {
      title: 'التحكم في رؤية عناصر واجهة المستخدم',
      description: 'تحكم كامل في إظهار أو إخفاء كل عنصر من عناصر الشاشة. ابدأ في وضع الخريطة النظيفة فقط أو أظهر الأشرطة والأدوات حسب الرغبة.',
      quickActions: 'إجراءات سريعة لتغيير وضع العرض',
      mapOnly: 'الخارطة فقط (عرض نظيف بدون أشرطة)',
      hideAll: 'إخفاء كافة عناصر الواجهة الإضافية',
      showAll: 'إظهار كافة عناصر الواجهة التكتيكية',
      restoreDefaults: 'استعادة وضع الرؤية الافتراضي',
      componentsTitle: 'مفاتيح إظهار/إخفاء العناصر بشكل فردي',
      showHeader: 'شريط العنوان وشعار المنظومة العلوي',
      showTerrainTabs: 'ألسنة اختيار الخارطة (إيفرون، أرلاند، كولغويف)',
      showMobileTabs: 'ألسنة التبديل التكتيكية للأجهزة المحمولة',
      showLiveSolutionPill: 'شريط قراءة الرماية المباشرة (السمت/الارتفاع/الحلقة)',
      showMapTypeSelector: 'محدد نوع الخارطة (طبوغرافي / قمر صناعي / رسم)',
      showMarkerControls: 'أدوات تحديد مواقع المدفع والهدف والعلامات',
      showMapTools: 'أدوات القياس والمسطرة وتوسيط المهمة والطقس',
      showFcsButton: 'زر لوحة حاسبة إدارة النيران (FCS)',
      showSettingsButton: 'زر الإعدادات على شريط أدوات الخارطة',
      showZoomControls: 'أزرار التكبير والتصغير (+ / -)',
      showBottomCoordinatesHud: 'شريط إحداثيات الماوس والشبكة أسفل الشاشة',
      menuPosition: 'موقع زر القائمة ثلاثية النقاط',
      menuSize: 'حجم زر القائمة ثلاثية النقاط',
      threeDotTooltip: 'قائمة الإعدادات والرؤية السريعة',
      threeDotTitle: 'التحكم التكتيكي السريع',
      openFullSettings: 'فتح لوحة الإعدادات الشاملة',
      closeMenu: 'إغلاق القائمة',
    },
    storage: {
      description: 'تُحفظ كل إعداداتك وعلاماتك داخل متصفحك فقط (localStorage) ولا تُرسل إلى أي خادم. الإنترنت يُستخدم فقط لتحميل صور الخريطة.',
      siteDataNotice: 'تنبيه هام: مسح بيانات الموقع أو ذاكرة التخزين المؤقت للمتصفح سيؤدي إلى مسح الإعدادات والعلامات المحفوظة ما لم تقم بتصدير نسخة احتياطية.',
      exportButton: 'تصدير الإعدادات والبيانات (ملف JSON)',
      importButton: 'استيراد ملف النسخة الاحتياطية (JSON)',
      clearStorageButton: 'إعادة ضبط المصنع (مسح شامل للبيانات)',
      clearPreferencesOnly: 'إعادة ضبط مظهر الواجهة فقط',
      clearUserDataOnly: 'مسح العلامات والهاونات المخصصة',
      clearSuccess: 'تم مسح البيانات المحددة من المتصفح بنجاح.',
      exportSuccess: 'تم تصدير ملف النسخة الاحتياطية بنجاح.',
      importSuccess: 'تم استيراد النسخة الاحتياطية وتطبيقها بنجاح.',
      importError: 'صيغة ملف النسخة الاحتياطية غير صالحة. يرجى التحقق من الملف.',
    },
    mortar: {
      americanName: 'هاون M252 عيار 81 ملم (أمريكي)',
      russianName: 'هاون 2B14 بودنس عيار 82 ملم (روسي)',
      minElevation: 'الحد الأدنى للارتفاع',
      maxElevation: 'الحد الأقصى للارتفاع',
      angularSystem: 'نظام قياس الزوايا',
      verificationStatus: 'حالة التحقق من البيانات',
      requiresVerification: 'يتطلب التحقق من مطابقة الحسابات مع التطبيق الفعلي داخل لعبة Arma Reforger',
      sourceInfo: 'المعلومات المرجعية للمصدر',
      customMortars: 'سجلات الهاون المخصصة للمستخدم',
      addCustomMortar: 'إضافة سجل هاون مخصص',
      duplicate: 'نسخ السجل',
      delete: 'حذف',
      decimalPrecision: 'دقة المنازل العشرية',
      angularFormat: 'صيغة عرض الزوايا',
    },
    mortarSystem: {
      title: 'منظومة معلومات الهاون والمواصفات المرجعية',
      subtitle: 'المواصفات الشاملة، أصناف الذخائر، جداول المدى، وحالة التحقق من البيانات',
      selectMortar: 'اختر منظومة الهاون',
      americanMortar: 'هاون M252 عيار 81 ملم (أمريكي)',
      russianMortar: 'هاون 2B14 بودنس عيار 82 ملم (روسي)',
      overview: 'نظرة عامة على الهاون',
      specifications: 'المواصفات الفنية المعتمدة',
      ammunition: 'أصناف الذخائر ومواصفاتها',
      chargeInfo: 'تكوين الشحنات وحلقات الدفع',
      rangeReference: 'جداول المدى المرجعية',
      verificationNotes: 'مستوى الثقة وحالة التحقق من البيانات',
      sourceTransparency: 'شفافية المصادر وسجل الأدلة',
      minElevation: 'الحد الأدنى للارتفاع',
      maxElevation: 'الحد الأقصى للارتفاع',
      angularSystem: 'نظام قياس الزوايا',
      caliber: 'العيار',
      sightUnit: 'منظار ووحدة التسديد',
      faction: 'العقيدة / الدولة التكتيكية',
      filterByAmmo: 'تصفية حسب نوع الذخيرة',
      filterByCharge: 'تصفية حسب الشحنة / الحلقة',
      filterByStatus: 'تصفية حسب حالة التحقق',
      allAmmo: 'كافة أنواع الذخائر',
      allCharges: 'الحلقة ٤ فقط',
      allStatuses: 'كافة حالات التحقق',
      colAmmo: 'الذخيرة',
      colCharge: 'الشحنة / الحلقة',
      colMinRange: 'المدى الأدنى (متر)',
      colMaxRange: 'المدى الأقصى (متر)',
      colStatus: 'حالة التحقق',
      colNotes: 'الملاحظات البالستية والمصادر',
      colSource: 'المرجع والدليل',
      verified: 'مؤكد (VERIFIED)',
      partiallyVerified: 'مؤكد جزئياً (PARTIALLY VERIFIED)',
      unverified: 'غير مؤكد (UNVERIFIED)',
      conflicting: 'متعارض (CONFLICTING)',
      missing: 'مفقود (MISSING)',
      statusVerifiedDesc: 'مقروء بوضوح في أدلة اللعبة الرسمية أو تم التأكد منه بالرماية الميدانية المستقلة.',
      statusPartiallyVerifiedDesc: 'غير مكتمل أو مستخلص من قراءات نصوص أولية تتطلب تأكيداً إضافياً.',
      statusUnverifiedDesc: 'لم يتم تأكيده بشكل مستقل في الإصدار الحالي للعبة Arma Reforger.',
      statusConflictingDesc: 'يوجد مصدران أو أكثر بقيم متعارضة؛ تم حفظها كملاحظات مرجعية غير مؤكدة دون تصحيح صامت.',
      statusMissingDesc: 'المعلومات المطلوبة غير متوفرة في التوثيق الرسمي؛ تترك الحقول فارغة بدلاً من ابتكار أرقام وهمية.',
      missingSnapshotNotice: 'تنبيه: ملف mortar_snapshot.md لم يكن موجوداً في المشروع. تم جمع الأدلة الموثقة مباشرة من جداول الرماية المعتمدة وحدود مناظير التسديد والملاحظات المسجلة. التحقق قيد الانتظار لبيانات قذائف الدخان والإنارة الروسية.',
      requiredEvidenceTitle: 'الأدلة المرجعية المطلوبة والتحقق المعلق',
      conflictingReadingsTitle: 'الملاحظات المرجعية المتعارضة المسجلة',
      notVerifiedLabel: 'غير مؤكد',
      metersUnit: 'متر',
      closePanel: 'إغلاق لوحة المعلومات',
    },
  },
};

export const PLATFORM_LOCALE_STORAGE_KEY = 'multigame_platform_locale_v1';

export interface PlatformLocaleOption {
  code: PlatformLocale;
  shortLabel: string;
  nativeLabel: string;
  dir: 'rtl' | 'ltr';
}

export const PLATFORM_LOCALES: PlatformLocaleOption[] = [
  { code: 'ar', shortLabel: 'AR', nativeLabel: 'العربية', dir: 'rtl' },
  { code: 'en', shortLabel: 'EN', nativeLabel: 'English', dir: 'ltr' },
  { code: 'fr', shortLabel: 'FR', nativeLabel: 'Français', dir: 'ltr' },
  { code: 'es', shortLabel: 'ES', nativeLabel: 'Español', dir: 'ltr' },
  { code: 'tr', shortLabel: 'TR', nativeLabel: 'Türkçe', dir: 'ltr' },
  { code: 'ru', shortLabel: 'RU', nativeLabel: 'Русский', dir: 'ltr' },
];

export const VALID_PLATFORM_LOCALES: readonly PlatformLocale[] = ['ar', 'en', 'fr', 'es', 'tr', 'ru'];

export function isValidPlatformLocale(value: unknown): value is PlatformLocale {
  return typeof value === 'string' && VALID_PLATFORM_LOCALES.includes(value as PlatformLocale);
}

export function isRtlLocale(locale: PlatformLocale): boolean {
  return locale === 'ar';
}

export function syncDocumentLocale(locale: PlatformLocale, pageTitle?: string): void {
  if (typeof document === 'undefined' || !document.documentElement) return;
  document.documentElement.lang = locale;
  document.documentElement.dir = isRtlLocale(locale) ? 'rtl' : 'ltr';
  if (pageTitle && pageTitle.trim()) {
    document.title = pageTitle.trim();
  }
}

export function loadPlatformLocale(fallback: PlatformLocale = 'ar'): PlatformLocale {
  try {
    const storage =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : typeof localStorage !== 'undefined'
        ? localStorage
        : null;
    if (!storage) return fallback;
    const saved = storage.getItem(PLATFORM_LOCALE_STORAGE_KEY);
    if (isValidPlatformLocale(saved)) return saved;
  } catch {
    // ignore storage read errors
  }
  return fallback;
}

export function savePlatformLocale(locale: PlatformLocale): void {
  try {
    const storage =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : typeof localStorage !== 'undefined'
        ? localStorage
        : null;
    if (!storage) return;
    storage.setItem(PLATFORM_LOCALE_STORAGE_KEY, locale);
  } catch {
    // ignore storage write errors
  }
}

export function normalizeBriefHeadline(rawText: string, maxChars = 62): string {
  const collapsed = (rawText || '').replace(/\s+/g, ' ').trim();
  if (!collapsed || collapsed.length <= maxChars) return collapsed;
  const sliced = collapsed.slice(0, maxChars - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cleanCut = lastSpace >= Math.floor(maxChars * 0.55) ? sliced.slice(0, lastSpace) : sliced;
  return `${cleanCut.trim()}…`;
}

export function pickLocalizedText(
  textMap: LocalizedTextMap | { en: string; ar: string } | undefined,
  locale: PlatformLocale,
  fallbackText = '',
): string {
  if (!textMap) return fallbackText;
  const record = textMap as Partial<Record<PlatformLocale, string>>;
  return record[locale]?.trim() || record.en?.trim() || record.ar?.trim() || fallbackText;
}

export function formatNewsDate(iso: string, locale: PlatformLocale): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    const intlLocale =
      locale === 'ar'
        ? 'ar-EG'
        : locale === 'fr'
        ? 'fr-FR'
        : locale === 'es'
        ? 'es-ES'
        : locale === 'tr'
        ? 'tr-TR'
        : locale === 'ru'
        ? 'ru-RU'
        : 'en-US';
    return new Intl.DateTimeFormat(intlLocale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(d);
  } catch {
    return iso.slice(0, 10);
  }
}

const CATEGORY_LABELS: Record<CommunityMarkerCategory, Record<PlatformLocale, string>> = {
  secret: {
    ar: 'أسرار',
    en: 'Secrets',
    fr: 'Secrets',
    es: 'Secretos',
    tr: 'Sırlar',
    ru: 'Секреты',
  },
  treasure: {
    ar: 'كنوز',
    en: 'Treasures',
    fr: 'Trésors',
    es: 'Tesoros',
    tr: 'Hazineler',
    ru: 'Сокровища',
  },
  mystery: {
    ar: 'ألغاز',
    en: 'Mysteries',
    fr: 'Mystères',
    es: 'Misterios',
    tr: 'Gizemler',
    ru: 'Загадки',
  },
  rare_vehicle: {
    ar: 'مركبات',
    en: 'Vehicles',
    fr: 'Véhicules',
    es: 'Vehículos',
    tr: 'Araçlar',
    ru: 'Транспорт',
  },
  weapon: {
    ar: 'أسلحة',
    en: 'Weapons',
    fr: 'Armes',
    es: 'Armas',
    tr: 'Silahlar',
    ru: 'Оружие',
  },
  container_poi: {
    ar: 'أماكن مهمة',
    en: 'Important Places',
    fr: 'Lieux clés',
    es: 'Lugares clave',
    tr: 'Önemli Yerler',
    ru: 'Важные места',
  },
};

export function getCategoryLabel(cat: CommunityMarkerCategory, locale: PlatformLocale): string {
  return CATEGORY_LABELS[cat]?.[locale] || CATEGORY_LABELS[cat]?.en || cat;
}

const NEWS_CATEGORY_LABELS: Record<NewsCategory, Record<PlatformLocale, string>> = {
  update: {
    ar: 'تحديث',
    en: 'Update',
    fr: 'Mise à jour',
    es: 'Actualización',
    tr: 'Güncelleme',
    ru: 'Обновление',
  },
  event: {
    ar: 'حدث مباشر',
    en: 'Event',
    fr: 'Événement',
    es: 'Evento',
    tr: 'Etkinlik',
    ru: 'Событие',
  },
  promo: {
    ar: 'عرض ومكافآت',
    en: 'Promo',
    fr: 'Promo',
    es: 'Promo',
    tr: 'Kampanya',
    ru: 'Бонус',
  },
  secret: {
    ar: 'سر مكتشف',
    en: 'New Secret',
    fr: 'Nouveau secret',
    es: 'Nuevo secreto',
    tr: 'Yeni Sır',
    ru: 'Новый секрет',
  },
  guide: {
    ar: 'دليل تكتيكي',
    en: 'Guide',
    fr: 'Guide',
    es: 'Guía',
    tr: 'Rehber',
    ru: 'Гайд',
  },
};

export function getNewsCategoryLabel(cat: NewsCategory, locale: PlatformLocale): string {
  return NEWS_CATEGORY_LABELS[cat]?.[locale] || NEWS_CATEGORY_LABELS[cat]?.en || cat;
}

export interface PlatformStrings {
  brandTitle: string;
  brandSubtitle: string;
  mapHubBtn: string;
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  enterPlatformBtn: string;
  resumeMapPrefix: string;
  quickJumpLabel: string;
  gamesReadySuffix: string;
  heroCaption: string;
  pillar1Title: string;
  pillar1Desc: string;
  pillar2Title: string;
  pillar2Desc: string;
  pillar3Title: string;
  pillar3Desc: string;
  pillar4Title: string;
  pillar4Desc: string;
  footerIsolationNote: string;
  ownerPanelLabel: string;
  adminBtnLabel: string;
  newsSectionTitle: string;
  newsSectionSubtitle: string;
  newsAllGames: string;
  newsOpenMap: string;
  newsExternalLink: string;
  newsEmpty: string;
  newsAiTag: string;
  topHomeAria: string;
  topGamesBtn: string;
  topSwitchHint: string;
  topSearchPlaceholder: string;
  topSearchMobilePlaceholder: string;
  topSearchNoResults: string;
  adLabel: string;
  adSponsoredDefault: string;
  adDismissAria: string;
  hubTitle: string;
  hubSubtitle: string;
  hubSignIn: string;
  hubSignOut: string;
  hubClose: string;
  hubActiveLabel: string;
  hubSelectMap: string;
  hubAddMap: string;
  hubNoMaps: string;
  hubArmaMeta: string;
  hubExploreMapsUnit: string;
  hubMarkersUnit: string;
  hubVerifiedUnit: string;
  hubSecretsUnit: string;
  hubRoutesUnit: string;
  hubNewsTitle: string;
  // Explore & Iframe maps
  explorePinsLabel: string;
  exploreRoutesBtn: string;
  exploreScoresBtn: string;
  exploreAddBtn: string;
  exploreCancelBtn: string;
  exploreClickMapPrompt: string;
  exploreFiltersLabel: string;
  exploreFilterCategory: string;
  exploreFilterStatus: string;
  exploreAllCategories: string;
  exploreAllStatuses: string;
  exploreStatusVerified: string;
  exploreStatusPending: string;
  exploreStatusDisputed: string;
  exploreResetFilters: string;
  exploreStatusLoadingMap: string;
  exploreMapFallbackNotice: string;
  exploreIframeSubtitle: string;
  exploreCommunityPinsBtn: string;
  exploreOpenNewTab: string;
  exploreBlockedEmbedTitle: string;
  exploreCompanionTitle: string;
  exploreTabPins: string;
  exploreTabRoutes: string;
  exploreTabScores: string;
  exploreFormTitleLabel: string;
  exploreFormDescLabel: string;
  exploreFormGuideLabel: string;
  exploreFormImageLabel: string;
  exploreUploadThumb: string;
  exploreSaveBtn: string;
  exploreRouteCreateBtn: string;
  exploreRouteNeed3: string;
  exploreRouteTitlePlaceholder: string;
  exploreRouteDescPlaceholder: string;
  exploreRoutePickMarkers: string;
  exploreRouteSaveBtn: string;
  exploreRouteEmpty: string;
  explorePointsTitle: string;
  explorePointsRules: string;
  explorePointsUnit: string;
  exploreTipsPlaceholder: string;
  exploreTipsSend: string;
  exploreHowToReach: string;
  explorePinnedLabel: string;
  exploreDeleteConfirm: string;
  exploreDeleteBtn: string;
  exploreWaitPrefix: string;
  exploreWaitSuffix: string;
  exploreSignInAction: string;
  noMapTitle: string;
  noMapDesc: string;
  addFirstMap: string;
  dismissLabel: string;
  signInError: string;
  // Quick Tactical Control Panel
  qcTitle: string;
  qcDisplayModesTitle: string;
  qcFullViewBtn: string;
  qcCleanMapBtn: string;
  qcRestoreDefaultBtn: string;
  qcRestoreConfirmPrompt: string;
  qcYes: string;
  qcCancel: string;
  qcToolsTitle: string;
  qcReferenceLabel: string;
  qcFilterMarkersBtn: string;
  qcDistanceRulerBtn: string;
  qcCenterMapBtn: string;
  qcMyMarkersBtn: string;
  qcRoutesToolBtn: string;
  qcExplorersToolBtn: string;
  qcCompanionToolBtn: string;
  qcCustomizeTitle: string;
  qcGroupMapElements: string;
  qcGroupBarsPanels: string;
  qcGroupButtonPos: string;
  qcSavedFooterNote: string;
  qcShowTopBar: string;
  qcShowFilterBar: string;
  qcShowRoutesBar: string;
  qcShowZoomControls: string;
  qcShowBottomBar: string;
  qcShowCompanionDrawer: string;
  qcPosTopRight: string;
  qcPosTopLeft: string;
  qcPosBottomRight: string;
  qcPosBottomLeft: string;
  qcRulerPromptFirst: string;
  qcRulerPromptSecond: string;
  qcRulerResultLabel: string;
  qcRulerClear: string;
  qcMyMarkersActiveBadge: string;
  // Genres & Portal 5-Tabs
  genreAll: string;
  genreOpenWorld: string;
  genreActionRpg: string;
  genreSurvivalClassic: string;
  portalTabMaps: string;
  portalTabSecrets: string;
  portalTabSettings: string;
  portalTabNews: string;
  portalTabQa: string;
  // Secrets & Treasures Tab
  secretsTitle: string;
  secretsSubtitle: string;
  secretsSearchPlaceholder: string;
  secretsDifficultyAll: string;
  secretsDifficultyEasy: string;
  secretsDifficultyMedium: string;
  secretsDifficultyHard: string;
  secretsViewOnMap: string;
  secretsUnlockSteps: string;
  secretsEmpty: string;
  secretsVerifiedTag: string;
  secretsWhatsHere: string;
  secretsCategoryAll: string;
  newsReadBrief: string;
  newsGoToSecrets: string;
  newsHeadlinesTitle: string;
  newsPauseScroll: string;
  newsResumeScroll: string;
  // Settings & Optimization Tab
  settingsTitle: string;
  settingsSubtitle: string;
  settingsPresetMaxFps: string;
  settingsPresetBestVisuals: string;
  settingsPresetConsole: string;
  settingsPresetLowSpec: string;
  settingsGroupGraphics: string;
  settingsGroupSensitivity: string;
  settingsGroupAudio: string;
  settingsGroupControls: string;
  settingsCopyBtn: string;
  settingsCopiedLabel: string;
  // Community Q&A Hub Tab
  qaTitle: string;
  qaSubtitle: string;
  qaSearchPlaceholder: string;
  qaAskPlaceholder: string;
  qaAskBtn: string;
  qaAnswerPlaceholder: string;
  qaAnswerBtn: string;
  qaHelpfulBtn: string;
  qaVerifiedBadge: string;
  qaAiBadge: string;
  qaEmpty: string;
  qaCooldownNotice: string;
  // Zero-Error Failover & AI Moderation
  failoverActiveNotice: string;
  circuitSwitchNotice: string;
  moderationPendingNotice: string;
  moderationVerifiedNotice: string;
}

const PLATFORM_TRANSLATIONS: Record<PlatformLocale, PlatformStrings> = {
  ar: {
    brandTitle: 'أطلس الخرائط التكتيكية والاستكشاف',
    brandSubtitle: 'GTA 6 · Arma Reforger · RDR2 · Elden Ring',
    mapHubBtn: 'مركز الخرائط',
    heroEyebrow: 'منصة خرائط متعددة الألعاب · مجتمعية وتكتيكية',
    heroTitle: 'اكشف الأسرار والكنوز، وخطط مساراتك بدقة',
    heroSubtitle:
      'منصة موحّدة تجمع خرائط العالم المفتوح التفاعلية (GTA 6، Red Dead Redemption 2، Elden Ring) مع حاسبة الهاون التكتيكية لـ Arma Reforger بعزل كامل لكل لعبة، مع التبديل الصامت للمصادر والأخبار المباشرة.',
    enterPlatformBtn: 'دخول المنصة واستعراض الخرائط',
    resumeMapPrefix: 'استكمال آخر خريطة:',
    quickJumpLabel: 'انتقال مباشر:',
    gamesReadySuffix: 'ألعاب جاهزة للاستكشاف',
    heroCaption: 'ليونيدا الـ 6 مناطق · الغرب المتوحش · الأراضي الوسطى · إيفرون',
    pillar1Title: 'خرائط الأسرار والكنوز التفاعلية',
    pillar1Desc: 'استكشف ولاية ليونيدا في GTA 6 بمناطقها الست مع تفاصيل الوصول والصور، وخرائط RDR2 و Elden Ring التفاعلية.',
    pillar2Title: 'حاسبة Arma Reforger التكتيكية',
    pillar2Desc: 'منظومة مدفعية باليستية معزولة تماماً لخرائط Everon و Arland و Kolguyev بحسابات السمت والزاوية بدقة.',
    pillar3Title: 'مسارات الاستكشاف ونقاط المكتشف',
    pillar3Desc: 'اربط 3 إلى 5 نقاط في مسار مرقّم واحد واكسب نقاط المكتشف عند تأكيد مواقعك من بقية اللاعبين.',
    pillar4Title: 'تبديل مصادر تلقائي وحماية',
    pillar4Desc: 'تحويل صامت للمصادر البديلة عند تعطل الرابط مع تحقق جماعي وحذف فوري للمشاركات الوهمية عند -3.',
    footerIsolationNote: 'بيانات كل لعبة وخريطة محفوظة بشكل معزول تماماً',
    ownerPanelLabel: 'لوحة تحكم المالك',
    adminBtnLabel: 'لوحة الأدمن',
    newsSectionTitle: 'آخر أخبار وأحداث الألعاب',
    newsSectionSubtitle: 'تحديثات الخرائط، المواقع السرية الجديدة، والأحداث الجارية',
    newsAllGames: 'كل الألعاب',
    newsOpenMap: 'فتح الخريطة',
    newsExternalLink: 'التفاصيل',
    newsEmpty: 'لا توجد أخبار منشورة لهذا التصنيف حالياً.',
    newsAiTag: 'ملخص ذكي',
    topHomeAria: 'الواجهة الرئيسية',
    topGamesBtn: 'الألعاب',
    topSwitchHint: 'اضغط لتبديل اللعبة أو الخريطة',
    topSearchPlaceholder: 'بحث سريع عن موقع أو علامة...',
    topSearchMobilePlaceholder: 'ابحث عن منطقة، سر، كنز، أو علامة...',
    topSearchNoResults: 'لا توجد نتائج مطابقة على هذه الخريطة',
    adLabel: 'إعلان',
    adSponsoredDefault: 'محتوى موصى به',
    adDismissAria: 'إخفاء الإعلان',
    hubTitle: 'مركز الألعاب والخرائط',
    hubSubtitle: 'اختر اللعبة والخريطة الفرعية للتنقل واستكشاف المواقع',
    hubSignIn: 'دخول Google',
    hubSignOut: 'خروج',
    hubClose: 'إغلاق',
    hubActiveLabel: 'نشطة الآن',
    hubSelectMap: 'اختر الخريطة الفرعية:',
    hubAddMap: 'خريطة جديدة',
    hubNoMaps: 'لا توجد خرائط متاحة لهذه اللعبة حالياً.',
    hubArmaMeta: 'حاسبة هاون تكتيكية · 3 خرائط',
    hubExploreMapsUnit: 'خريطة استكشافية',
    hubMarkersUnit: 'علامة',
    hubVerifiedUnit: 'مؤكدة',
    hubSecretsUnit: 'سر وكنز',
    hubRoutesUnit: 'مسار',
    hubNewsTitle: 'آخر الأخبار والأحداث',
    explorePinsLabel: 'علامة',
    exploreRoutesBtn: 'المسارات',
    exploreScoresBtn: 'المكتشفون',
    exploreAddBtn: 'إضافة موقع',
    exploreCancelBtn: 'إلغاء الإضافة',
    exploreClickMapPrompt: 'اضغط على أي مكان في الخريطة لوضع العلامة',
    exploreFiltersLabel: 'تصفية',
    exploreFilterCategory: 'التصنيف',
    exploreFilterStatus: 'الحالة',
    exploreAllCategories: 'الكل',
    exploreAllStatuses: 'الكل',
    exploreStatusVerified: 'مؤكدة',
    exploreStatusPending: 'قيد التحقق',
    exploreStatusDisputed: 'مشكوك بها',
    exploreResetFilters: 'إعادة ضبط',
    exploreStatusLoadingMap: 'جارٍ فحص وتجهيز أفضل مصدر للخريطة...',
    exploreMapFallbackNotice: 'تعذر تحميل كافة مصادر الخريطة الخارجية حالياً.',
    exploreIframeSubtitle: 'خريطة تفاعلية مدمجة بأمان مع نقاط المجتمع',
    exploreCommunityPinsBtn: 'نقاط ومسارات المجتمع',
    exploreOpenNewTab: 'فتح في تبويب مستقل',
    exploreBlockedEmbedTitle: 'تعذر تحميل رابط التضمين في المتصفح',
    exploreCompanionTitle: 'لوحة المجتمع والاستكشاف',
    exploreTabPins: 'النقاط',
    exploreTabRoutes: 'المسارات',
    exploreTabScores: 'المكتشفون',
    exploreFormTitleLabel: 'عنوان السر أو الكنز...',
    exploreFormDescLabel: 'الوصف...',
    exploreFormGuideLabel: 'طريقة الوصول (اختياري)...',
    exploreFormImageLabel: 'رابط صورة (اختياري)',
    exploreUploadThumb: 'رفع صورة مصغرة',
    exploreSaveBtn: 'حفظ النقطة',
    exploreRouteCreateBtn: 'إنشاء مسار استكشاف (3–5 نقاط)',
    exploreRouteNeed3: 'أضف 3 علامات على الأقل لإنشاء مسار',
    exploreRouteTitlePlaceholder: 'اسم المسار (مثال: مسار الكنوز)',
    exploreRouteDescPlaceholder: 'وصف مختصر للمسار...',
    exploreRoutePickMarkers: 'اختر 3 إلى 5 نقاط بالترتيب:',
    exploreRouteSaveBtn: 'حفظ المسار',
    exploreRouteEmpty: 'لا توجد مسارات استكشاف لهذه الخريطة بعد.',
    explorePointsTitle: 'قائمة نقاط المكتشف',
    explorePointsRules: 'يكسب اللاعب 10 نقاط لكل علامة مؤكدة (5+ أصوات)، ونقطتين لكل علامة نشطة، ونقطة لكل نصيحة.',
    explorePointsUnit: 'نقطة',
    exploreTipsPlaceholder: 'أضف نصيحة قصيرة...',
    exploreTipsSend: 'إرسال',
    exploreHowToReach: 'طريقة الوصول',
    explorePinnedLabel: 'مثبت',
    exploreDeleteConfirm: 'تأكيد الحذف',
    exploreDeleteBtn: 'حذف',
    exploreWaitPrefix: 'انتظر',
    exploreWaitSuffix: 'ث',
    exploreSignInAction: 'سجّل الدخول بـ Google لحفظ النقاط السحابية',
    noMapTitle: 'لا توجد خريطة نشطة',
    noMapDesc: 'لا توجد خريطة مضافة لهذه اللعبة بعد.',
    addFirstMap: 'إضافة خريطة الآن',
    dismissLabel: 'إغلاق',
    signInError: 'تعذر تسجيل الدخول عبر Google.',
    qcTitle: 'التحكم السريع',
    qcDisplayModesTitle: '1. أوضاع العرض السريعة',
    qcFullViewBtn: 'عرض كامل',
    qcCleanMapBtn: 'خريطة نظيفة',
    qcRestoreDefaultBtn: 'استعادة الافتراضي',
    qcRestoreConfirmPrompt: 'تأكيد الاستعادة؟',
    qcYes: 'نعم',
    qcCancel: 'إلغاء',
    qcToolsTitle: '2. الأدوات الفورية للمهمة',
    qcReferenceLabel: 'مرجع ومساعدة:',
    qcFilterMarkersBtn: 'تصفية العلامات',
    qcDistanceRulerBtn: 'مسطرة المسافة',
    qcCenterMapBtn: 'توسيط الخريطة',
    qcMyMarkersBtn: 'علاماتي المحفوظة',
    qcRoutesToolBtn: 'المسارات',
    qcExplorersToolBtn: 'المكتشفون',
    qcCompanionToolBtn: 'لوحة المجتمع',
    qcCustomizeTitle: '3. تخصيص العناصر والواجهة',
    qcGroupMapElements: 'أ. عناصر الخريطة والملاحة',
    qcGroupBarsPanels: 'ب. الأشرطة واللوحات',
    qcGroupButtonPos: 'ج. موقع زر القائمة',
    qcSavedFooterNote: 'الإعدادات محفوظة تلقائياً في المتصفح',
    qcShowTopBar: 'الشريط العلوي',
    qcShowFilterBar: 'شريط التصفية والمسارات',
    qcShowRoutesBar: 'شريط خطوات المسار',
    qcShowZoomControls: 'أزرار التكبير والتصغير',
    qcShowBottomBar: 'أزرار الإضافة والتوسيط السفلية',
    qcShowCompanionDrawer: 'لوحة النقاط والمسارات الجانبية',
    qcPosTopRight: 'أعلى اليمين',
    qcPosTopLeft: 'أعلى اليسار',
    qcPosBottomRight: 'أسفل اليمين',
    qcPosBottomLeft: 'أسفل اليسار',
    qcRulerPromptFirst: 'اضغط على الخريطة لتحديد نقطة القياس الأولى',
    qcRulerPromptSecond: 'اضغط لتحديد نقطة القياس الثانية',
    qcRulerResultLabel: 'المسافة المقاسة:',
    qcRulerClear: 'مسح المسطرة',
    qcMyMarkersActiveBadge: 'علاماتي المحفوظة فقط',
    genreAll: 'كل الألعاب',
    genreOpenWorld: 'عالم مفتوح',
    genreActionRpg: 'أكشن RPG',
    genreSurvivalClassic: 'بقاء وكلاسيك',
    portalTabMaps: 'الخرائط',
    portalTabSecrets: 'الأسرار والكنوز',
    portalTabSettings: 'الإعدادات والأداء',
    portalTabNews: 'أخبار اللعبة',
    portalTabQa: 'الاستفسارات',
    secretsTitle: 'دليل الأسرار والكنوز المكتشفة',
    secretsSubtitle: 'شروحات الوصول والكنوز الموثقة مع زر عرض مباشر على الخريطة التفاعلية',
    secretsSearchPlaceholder: 'ابحث عن سر، سلاح نادر، أو كنز...',
    secretsDifficultyAll: 'الكل',
    secretsDifficultyEasy: 'سهل',
    secretsDifficultyMedium: 'متوسط',
    secretsDifficultyHard: 'صعب',
    secretsViewOnMap: 'عرض على الخريطة',
    secretsUnlockSteps: 'خطوات الفتح والوصول',
    secretsEmpty: 'لا توجد أسرار مطابقة لبحثك حالياً.',
    secretsVerifiedTag: 'موثّق',
    secretsWhatsHere: 'شنو موجود هنا؟',
    secretsCategoryAll: 'كل التصنيفات',
    newsReadBrief: 'تفاصيل الخبر',
    newsGoToSecrets: 'استعراض الأسرار والمركبات',
    newsHeadlinesTitle: 'عناوين الأخبار',
    newsPauseScroll: 'إيقاف التمرير',
    newsResumeScroll: 'تشغيل التمرير',
    settingsTitle: 'أفضل إعدادات الأداء والحساسية',
    settingsSubtitle: 'قوالب محسّنة لأعلى إطارات أو أفضل جودة أو أجهزة الكونسول والأجهزة الضعيفة',
    settingsPresetMaxFps: 'أعلى إطارات (FPS)',
    settingsPresetBestVisuals: 'أفضل جودة بصرية',
    settingsPresetConsole: 'الكونسول (PS5 / Xbox)',
    settingsPresetLowSpec: 'أجهزة ضعيفة',
    settingsGroupGraphics: 'الرسوميات',
    settingsGroupSensitivity: 'الحساسية والتصويب',
    settingsGroupAudio: 'الصوت المحيطي',
    settingsGroupControls: 'التحكم والواجهة',
    settingsCopyBtn: 'نسخ',
    settingsCopiedLabel: 'تم النسخ',
    qaTitle: 'استفسارات وإجابات اللاعبين',
    qaSubtitle: 'اطرح سؤالك حول الخريطة أو المهام السرية واحصل على إجابة من المجتمع والمشرفين',
    qaSearchPlaceholder: 'ابحث في الأسئلة والإجابات...',
    qaAskPlaceholder: 'اكتب استفسارك هنا (مثال: أين أجد أفضل سلاح في البداية؟)...',
    qaAskBtn: 'نشر السؤال',
    qaAnswerPlaceholder: 'أضف إجابتك أو نصيحتك...',
    qaAnswerBtn: 'إرسال الرد',
    qaHelpfulBtn: 'مفيد',
    qaVerifiedBadge: 'إجابة موثّقة',
    qaAiBadge: 'مدقق ذكي',
    qaEmpty: 'لا توجد استفسارات بعد. كن أول من يطرح سؤالاً!',
    qaCooldownNotice: 'انتظر بضع ثوانٍ قبل إرسال سؤال جديد.',
    failoverActiveNotice: 'تم التبديل تلقائياً إلى الخريطة التفاعلية المحلية لضمان استقرار التشغيل.',
    circuitSwitchNotice: 'تم التبديل تلقائياً إلى مصدر بديل موثوق.',
    moderationPendingNotice: 'تم إرسال الموقع بنجاح ووُضع في قائمة المراجعة الذكية لكونه على الحافة أو مختصر الوصف.',
    moderationVerifiedNotice: 'اجتاز الموقع فحص الجودة الآلي وهو ظاهر الآن على الخريطة.',
  },
  en: {
    brandTitle: 'Atlas Game Maps Platform',
    brandSubtitle: 'GTA 6 · Arma Reforger · RDR2 · Elden Ring',
    mapHubBtn: 'Map Hub',
    heroEyebrow: 'MULTI-GAME EXPLORATION & TACTICAL PLATFORM',
    heroTitle: 'Uncover World Secrets, Routes & Tactical Coordinates',
    heroSubtitle:
      'One unified platform combining interactive open-world discovery maps (GTA 6, Red Dead Redemption 2, Elden Ring) with the isolated Arma Reforger artillery computer, automatic source fallback, and live game news.',
    enterPlatformBtn: 'Enter Platform & Browse Maps',
    resumeMapPrefix: 'Resume:',
    quickJumpLabel: 'Quick Jump:',
    gamesReadySuffix: 'GAMES READY TO EXPLORE',
    heroCaption: 'Leonida 6 Regions · Frontier · Lands Between · Everon',
    pillar1Title: 'Interactive Discovery Maps',
    pillar1Desc: 'Explore all 6 GTA 6 Leonida regions with access guides & screenshots alongside RDR2 and Elden Ring companion maps.',
    pillar2Title: 'Arma Reforger Tactical FCS',
    pillar2Desc: 'Isolated mortar ballistic calculator and grid planner for Everon, Arland, and Kolguyev without touching legacy data.',
    pillar3Title: 'Exploration Routes & Explorer Points',
    pillar3Desc: 'Chain 3 to 5 linked discoveries into a numbered route and earn Explorer Points as players verify your pins.',
    pillar4Title: 'Auto-Fallback & Crowd Trust',
    pillar4Desc: 'Seamless silent failover across backup map URLs and JSON feeds, with spam removal at -3 rejections.',
    footerIsolationNote: 'Every game and map maintains strictly isolated workspace storage.',
    ownerPanelLabel: 'Owner Control Panel',
    adminBtnLabel: 'Admin Panel',
    newsSectionTitle: 'Latest Game News & Events',
    newsSectionSubtitle: 'Fresh map updates, newly discovered secrets, and active community events',
    newsAllGames: 'All Games',
    newsOpenMap: 'Open Map',
    newsExternalLink: 'Details',
    newsEmpty: 'No published news items match this filter yet.',
    newsAiTag: 'AI Brief',
    topHomeAria: 'Landing Overview',
    topGamesBtn: 'Games',
    topSwitchHint: 'Switch game or map',
    topSearchPlaceholder: 'Quick search locations...',
    topSearchMobilePlaceholder: 'Search places, markers...',
    topSearchNoResults: 'No matching locations on this map',
    adLabel: 'Ad',
    adSponsoredDefault: 'Sponsored Content',
    adDismissAria: 'Dismiss ad',
    hubTitle: 'Game & Map Hub',
    hubSubtitle: 'Select a game and map to explore or run tactical planning',
    hubSignIn: 'Sign In',
    hubSignOut: 'Sign Out',
    hubClose: 'Close',
    hubActiveLabel: 'Active',
    hubSelectMap: 'Select Map:',
    hubAddMap: 'Add Map',
    hubNoMaps: 'No maps available yet.',
    hubArmaMeta: 'Tactical Artillery FCS · 3 Terrains',
    hubExploreMapsUnit: 'Explore Maps',
    hubMarkersUnit: 'markers',
    hubVerifiedUnit: 'verified',
    hubSecretsUnit: 'secrets & treasures',
    hubRoutesUnit: 'routes',
    hubNewsTitle: 'Latest News & Events',
    explorePinsLabel: 'pins',
    exploreRoutesBtn: 'Routes',
    exploreScoresBtn: 'Explorers',
    exploreAddBtn: 'Add Spot',
    exploreCancelBtn: 'Cancel Add',
    exploreClickMapPrompt: 'Tap anywhere on the map to place your pin',
    exploreFiltersLabel: 'Filters',
    exploreFilterCategory: 'Category',
    exploreFilterStatus: 'Status',
    exploreAllCategories: 'All',
    exploreAllStatuses: 'All',
    exploreStatusVerified: 'Verified',
    exploreStatusPending: 'Pending',
    exploreStatusDisputed: 'Disputed',
    exploreResetFilters: 'Reset',
    exploreStatusLoadingMap: 'Probing best available map source...',
    exploreMapFallbackNotice: 'All configured map sources failed to load.',
    exploreIframeSubtitle: 'Safe interactive map embed with companion community pins',
    exploreCommunityPinsBtn: 'Community Pins & Routes',
    exploreOpenNewTab: 'Open in New Tab',
    exploreBlockedEmbedTitle: 'Embed URL unavailable or blocked',
    exploreCompanionTitle: 'Companion Community Hub',
    exploreTabPins: 'Pins',
    exploreTabRoutes: 'Routes',
    exploreTabScores: 'Scores',
    exploreFormTitleLabel: 'Discovery title...',
    exploreFormDescLabel: 'Description...',
    exploreFormGuideLabel: 'How to reach (optional)...',
    exploreFormImageLabel: 'Image URL (optional)',
    exploreUploadThumb: 'Upload Thumbnail',
    exploreSaveBtn: 'Save Discovery',
    exploreRouteCreateBtn: 'Create Route (3–5 stops)',
    exploreRouteNeed3: 'Add at least 3 markers to build a route',
    exploreRouteTitlePlaceholder: 'Route title...',
    exploreRouteDescPlaceholder: 'Short route description...',
    exploreRoutePickMarkers: 'Pick 3–5 markers in order:',
    exploreRouteSaveBtn: 'Save Route',
    exploreRouteEmpty: 'No exploration routes yet.',
    explorePointsTitle: 'Explorer Leaderboard',
    explorePointsRules: 'Explorers earn 10 pts per verified pin (5+ confirms), 2 pts per active pin, and 1 pt per tip.',
    explorePointsUnit: 'pts',
    exploreTipsPlaceholder: 'Add a quick tip...',
    exploreTipsSend: 'Post',
    exploreHowToReach: 'How to Reach',
    explorePinnedLabel: 'Pinned',
    exploreDeleteConfirm: 'Confirm Delete',
    exploreDeleteBtn: 'Delete',
    exploreWaitPrefix: 'Wait',
    exploreWaitSuffix: 's',
    exploreSignInAction: 'Sign in with Google to save cloud pins',
    noMapTitle: 'No Active Map',
    noMapDesc: 'This game does not have an exploration map yet.',
    addFirstMap: 'Add First Map',
    dismissLabel: 'Dismiss',
    signInError: 'Could not sign in with Google.',
    qcTitle: 'Quick Controls',
    qcDisplayModesTitle: '1. Quick Display Modes',
    qcFullViewBtn: 'Full View',
    qcCleanMapBtn: 'Clean Map',
    qcRestoreDefaultBtn: 'Restore Default',
    qcRestoreConfirmPrompt: 'Confirm reset?',
    qcYes: 'Yes',
    qcCancel: 'Cancel',
    qcToolsTitle: '2. Instant Mission Tools',
    qcReferenceLabel: 'Reference & Help:',
    qcFilterMarkersBtn: 'Filter Markers',
    qcDistanceRulerBtn: 'Distance Ruler',
    qcCenterMapBtn: 'Center Map',
    qcMyMarkersBtn: 'My Saved Pins',
    qcRoutesToolBtn: 'Routes',
    qcExplorersToolBtn: 'Explorers',
    qcCompanionToolBtn: 'Community Hub',
    qcCustomizeTitle: '3. Interface Customization',
    qcGroupMapElements: 'A. Map & Navigation Elements',
    qcGroupBarsPanels: 'B. Toolbars & Panels',
    qcGroupButtonPos: 'C. Menu Button Corner',
    qcSavedFooterNote: 'Preferences auto-saved locally in browser',
    qcShowTopBar: 'Top Glass Bar',
    qcShowFilterBar: 'Filter & Routes Bar',
    qcShowRoutesBar: 'Active Route Bar',
    qcShowZoomControls: 'Zoom Controls',
    qcShowBottomBar: 'Bottom Add & Reset Controls',
    qcShowCompanionDrawer: 'Companion Sidebar Drawer',
    qcPosTopRight: 'Top Right',
    qcPosTopLeft: 'Top Left',
    qcPosBottomRight: 'Bottom Right',
    qcPosBottomLeft: 'Bottom Left',
    qcRulerPromptFirst: 'Click the map to place the first measurement point',
    qcRulerPromptSecond: 'Click again to measure distance to the second point',
    qcRulerResultLabel: 'Measured Distance:',
    qcRulerClear: 'Clear Ruler',
    qcMyMarkersActiveBadge: 'My Saved Pins Only',
    genreAll: 'All Games',
    genreOpenWorld: 'Open World',
    genreActionRpg: 'Action RPG',
    genreSurvivalClassic: 'Survival & Classic',
    portalTabMaps: 'Interactive Maps',
    portalTabSecrets: 'Secrets & Treasures',
    portalTabSettings: 'Settings & Specs',
    portalTabNews: 'Game News',
    portalTabQa: 'Q&A Hub',
    secretsTitle: 'Curated Secrets & Treasures',
    secretsSubtitle: 'Verified unlock guides with one-click deep links straight onto the interactive map',
    secretsSearchPlaceholder: 'Search secrets, rare vehicles, or treasures...',
    secretsDifficultyAll: 'All',
    secretsDifficultyEasy: 'Easy',
    secretsDifficultyMedium: 'Medium',
    secretsDifficultyHard: 'Hard',
    secretsViewOnMap: 'View on Map',
    secretsUnlockSteps: 'Unlock & Access Steps',
    secretsEmpty: 'No secrets match your current filter.',
    secretsVerifiedTag: 'Verified',
    secretsWhatsHere: "What's Here",
    secretsCategoryAll: 'All Types',
    newsReadBrief: 'Quick Brief',
    newsGoToSecrets: 'Open Secrets & Vehicles',
    newsHeadlinesTitle: 'News Headlines',
    newsPauseScroll: 'Pause scroll',
    newsResumeScroll: 'Resume scroll',
    settingsTitle: 'Recommended Settings & Performance',
    settingsSubtitle: 'Balanced configurations for competitive frame rates, best visuals, console, or low-spec PCs',
    settingsPresetMaxFps: 'Max FPS',
    settingsPresetBestVisuals: 'Best Visuals',
    settingsPresetConsole: 'Console (PS5 / Xbox)',
    settingsPresetLowSpec: 'Low-Spec PC',
    settingsGroupGraphics: 'Graphics',
    settingsGroupSensitivity: 'Sensitivity & Aim',
    settingsGroupAudio: 'Spatial Audio',
    settingsGroupControls: 'Controls & HUD',
    settingsCopyBtn: 'Copy',
    settingsCopiedLabel: 'Copied',
    qaTitle: 'Community Q&A Hub',
    qaSubtitle: 'Ask about hidden spots, routes, or build optimization and browse verified answers',
    qaSearchPlaceholder: 'Search questions and answers...',
    qaAskPlaceholder: 'Ask your question about this game...',
    qaAskBtn: 'Post Question',
    qaAnswerPlaceholder: 'Write a helpful answer...',
    qaAnswerBtn: 'Reply',
    qaHelpfulBtn: 'Helpful',
    qaVerifiedBadge: 'Verified Answer',
    qaAiBadge: 'AI Assisted',
    qaEmpty: 'No questions yet for this game. Ask the first one!',
    qaCooldownNotice: 'Please wait a few seconds before posting again.',
    failoverActiveNotice: 'Auto-switched to high-res local interactive map to guarantee zero-404 stability.',
    circuitSwitchNotice: 'Switched silently to verified backup source.',
    moderationPendingNotice: 'Location submitted and queued for smart review (map edge or brief description).',
    moderationVerifiedNotice: 'Location passed automated quality checks and is now live on the map.',
  },
  fr: {
    brandTitle: 'Atlas des Cartes Tactiques & Exploration',
    brandSubtitle: 'GTA 6 · Arma Reforger · RDR2 · Elden Ring',
    mapHubBtn: 'Centre Cartes',
    heroEyebrow: 'PLATEFORME MULTI-JEUX · EXPLORATION & TACTIQUE',
    heroTitle: 'Découvrez Secrets, Trésors et Coordonnées Tactiques',
    heroSubtitle:
      'Une plateforme unifiée réunissant les cartes interactives (GTA 6, RDR2, Elden Ring) et le calculateur balistique isolé d’Arma Reforger avec bascule automatique des sources et actualités en direct.',
    enterPlatformBtn: 'Entrer et Explorer les Cartes',
    resumeMapPrefix: 'Reprendre :',
    quickJumpLabel: 'Accès rapide :',
    gamesReadySuffix: 'JEUX PRÊTS À EXPLORER',
    heroCaption: 'Leonida 6 Régions · Frontier · Entre-terre · Everon',
    pillar1Title: 'Cartes Interactives & Secrets',
    pillar1Desc: 'Explorez les 6 régions de Leonida dans GTA 6 avec guides d’accès et captures, plus RDR2 et Elden Ring.',
    pillar2Title: 'Calculateur Arma Reforger',
    pillar2Desc: 'Calculateur d’artillerie isolé pour Everon, Arland et Kolguyev sans toucher aux données d’origine.',
    pillar3Title: 'Itinéraires & Points d’Explorateur',
    pillar3Desc: 'Reliez 3 à 5 points dans un itinéraire numéroté et gagnez des points lorsque la communauté confirme vos découvertes.',
    pillar4Title: 'Bascule Auto & Anti-Spam',
    pillar4Desc: 'Bascule silencieuse vers les sources de secours et suppression automatique des faux marqueurs à -3 votes.',
    footerIsolationNote: 'Chaque jeu et chaque carte conserve un stockage strictement isolé.',
    ownerPanelLabel: 'Panneau Propriétaire',
    adminBtnLabel: 'Admin',
    newsSectionTitle: 'Dernières Actualités & Événements',
    newsSectionSubtitle: 'Mises à jour de cartes, nouveaux secrets et événements en cours',
    newsAllGames: 'Tous les jeux',
    newsOpenMap: 'Ouvrir carte',
    newsExternalLink: 'Détails',
    newsEmpty: 'Aucune actualité publiée pour ce filtre.',
    newsAiTag: 'Synthèse IA',
    topHomeAria: 'Accueil',
    topGamesBtn: 'Jeux',
    topSwitchHint: 'Changer de jeu ou carte',
    topSearchPlaceholder: 'Recherche rapide de lieux...',
    topSearchMobilePlaceholder: 'Chercher lieux, marqueurs...',
    topSearchNoResults: 'Aucun résultat sur cette carte',
    adLabel: 'Pub',
    adSponsoredDefault: 'Contenu sponsorisé',
    adDismissAria: 'Fermer l’annonce',
    hubTitle: 'Centre des Jeux & Cartes',
    hubSubtitle: 'Choisissez un jeu et une carte pour explorer ou planifier',
    hubSignIn: 'Connexion',
    hubSignOut: 'Déconnexion',
    hubClose: 'Fermer',
    hubActiveLabel: 'Actif',
    hubSelectMap: 'Choisir la carte :',
    hubAddMap: 'Ajouter',
    hubNoMaps: 'Aucune carte disponible.',
    hubArmaMeta: 'Calculateur Tactique · 3 Terrains',
    hubExploreMapsUnit: 'Cartes',
    hubMarkersUnit: 'points',
    hubVerifiedUnit: 'vérifiés',
    hubSecretsUnit: 'secrets & trésors',
    hubRoutesUnit: 'itinéraires',
    hubNewsTitle: 'Actualités & Événements',
    explorePinsLabel: 'points',
    exploreRoutesBtn: 'Itinéraires',
    exploreScoresBtn: 'Classement',
    exploreAddBtn: 'Ajouter',
    exploreCancelBtn: 'Annuler',
    exploreClickMapPrompt: 'Touchez la carte pour placer votre marqueur',
    exploreFiltersLabel: 'Filtres',
    exploreFilterCategory: 'Catégorie',
    exploreFilterStatus: 'Statut',
    exploreAllCategories: 'Tout',
    exploreAllStatuses: 'Tout',
    exploreStatusVerified: 'Vérifié',
    exploreStatusPending: 'En attente',
    exploreStatusDisputed: 'Contesté',
    exploreResetFilters: 'Réinitialiser',
    exploreStatusLoadingMap: 'Vérification de la meilleure source de carte...',
    exploreMapFallbackNotice: 'Impossible de charger les sources de la carte.',
    exploreIframeSubtitle: 'Carte intégrée sécurisée avec points communautaires',
    exploreCommunityPinsBtn: 'Points & Itinéraires',
    exploreOpenNewTab: 'Nouvel onglet',
    exploreBlockedEmbedTitle: 'Lien intégré bloqué ou indisponible',
    exploreCompanionTitle: 'Compagnon Communautaire',
    exploreTabPins: 'Points',
    exploreTabRoutes: 'Trajets',
    exploreTabScores: 'Scores',
    exploreFormTitleLabel: 'Titre de la découverte...',
    exploreFormDescLabel: 'Description...',
    exploreFormGuideLabel: 'Comment y accéder (optionnel)...',
    exploreFormImageLabel: 'URL image (optionnel)',
    exploreUploadThumb: 'Importer miniature',
    exploreSaveBtn: 'Enregistrer',
    exploreRouteCreateBtn: 'Créer un itinéraire (3–5 points)',
    exploreRouteNeed3: 'Ajoutez au moins 3 points pour créer un trajet',
    exploreRouteTitlePlaceholder: 'Nom du trajet...',
    exploreRouteDescPlaceholder: 'Brève description...',
    exploreRoutePickMarkers: 'Choisissez 3 à 5 points dans l’ordre :',
    exploreRouteSaveBtn: 'Enregistrer trajet',
    exploreRouteEmpty: 'Aucun itinéraire pour cette carte.',
    explorePointsTitle: 'Classement des Explorateurs',
    explorePointsRules: 'Gagnez 10 pts par point vérifié (5+ votes), 2 pts par point actif et 1 pt par astuce.',
    explorePointsUnit: 'pts',
    exploreTipsPlaceholder: 'Ajouter une astuce...',
    exploreTipsSend: 'Publier',
    exploreHowToReach: 'Accès',
    explorePinnedLabel: 'Épinglé',
    exploreDeleteConfirm: 'Confirmer',
    exploreDeleteBtn: 'Supprimer',
    exploreWaitPrefix: 'Attendre',
    exploreWaitSuffix: 's',
    exploreSignInAction: 'Connectez-vous avec Google pour sauvegarder',
    noMapTitle: 'Aucune carte active',
    noMapDesc: 'Ce jeu n’a pas encore de carte d’exploration.',
    addFirstMap: 'Ajouter une carte',
    dismissLabel: 'Fermer',
    signInError: 'Échec de connexion Google.',
    qcTitle: 'Contrôles Rapides',
    qcDisplayModesTitle: '1. Modes d’Affichage',
    qcFullViewBtn: 'Vue Complète',
    qcCleanMapBtn: 'Carte Épurée',
    qcRestoreDefaultBtn: 'Réinitialiser',
    qcRestoreConfirmPrompt: 'Confirmer ?',
    qcYes: 'Oui',
    qcCancel: 'Annuler',
    qcToolsTitle: '2. Outils Instantanés',
    qcReferenceLabel: 'Référence & Aide :',
    qcFilterMarkersBtn: 'Filtrer Points',
    qcDistanceRulerBtn: 'Règle Distance',
    qcCenterMapBtn: 'Centrer Carte',
    qcMyMarkersBtn: 'Mes Points',
    qcRoutesToolBtn: 'Itinéraires',
    qcExplorersToolBtn: 'Classement',
    qcCompanionToolBtn: 'Panneau Social',
    qcCustomizeTitle: '3. Personnalisation Interface',
    qcGroupMapElements: 'A. Carte & Navigation',
    qcGroupBarsPanels: 'B. Barres & Panneaux',
    qcGroupButtonPos: 'C. Position du Bouton',
    qcSavedFooterNote: 'Paramètres sauvegardés automatiquement',
    qcShowTopBar: 'Barre Supérieure',
    qcShowFilterBar: 'Barre Filtres & Trajets',
    qcShowRoutesBar: 'Barre Itinéraire Actif',
    qcShowZoomControls: 'Boutons Zoom',
    qcShowBottomBar: 'Contrôles Inférieurs',
    qcShowCompanionDrawer: 'Panneau Latéral',
    qcPosTopRight: 'Haut Droite',
    qcPosTopLeft: 'Haut Gauche',
    qcPosBottomRight: 'Bas Droite',
    qcPosBottomLeft: 'Bas Gauche',
    qcRulerPromptFirst: 'Cliquez sur la carte pour placer le premier point',
    qcRulerPromptSecond: 'Cliquez pour mesurer jusqu’au second point',
    qcRulerResultLabel: 'Distance mesurée :',
    qcRulerClear: 'Effacer',
    qcMyMarkersActiveBadge: 'Mes points uniquement',
    genreAll: 'Tous les jeux',
    genreOpenWorld: 'Monde ouvert',
    genreActionRpg: 'Action RPG',
    genreSurvivalClassic: 'Survie & Classiques',
    portalTabMaps: 'Cartes',
    portalTabSecrets: 'Secrets & Trésors',
    portalTabSettings: 'Paramètres & Perf',
    portalTabNews: 'Actualités',
    portalTabQa: 'Questions & Réponses',
    secretsTitle: 'Secrets & Trésors Vérifiés',
    secretsSubtitle: 'Guides d’accès vérifiés avec ouverture directe sur la carte interactive',
    secretsSearchPlaceholder: 'Chercher un secret, véhicule ou trésor...',
    secretsDifficultyAll: 'Tout',
    secretsDifficultyEasy: 'Facile',
    secretsDifficultyMedium: 'Moyen',
    secretsDifficultyHard: 'Difficile',
    secretsViewOnMap: 'Voir sur la carte',
    secretsUnlockSteps: 'Étapes d’accès',
    secretsEmpty: 'Aucun secret trouvé pour ce filtre.',
    secretsVerifiedTag: 'Vérifié',
    secretsWhatsHere: "Ce qu'on y trouve",
    secretsCategoryAll: 'Tous types',
    newsReadBrief: 'Aperçu rapide',
    newsGoToSecrets: 'Voir Secrets & Véhicules',
    newsHeadlinesTitle: 'Titres d’actualité',
    newsPauseScroll: 'Mettre en pause',
    newsResumeScroll: 'Reprendre',
    settingsTitle: 'Paramètres Optimaux & Performance',
    settingsSubtitle: 'Profils optimisés pour FPS max, graphismes ultra, console ou PC modeste',
    settingsPresetMaxFps: 'FPS Max',
    settingsPresetBestVisuals: 'Qualité Max',
    settingsPresetConsole: 'Console',
    settingsPresetLowSpec: 'PC Modeste',
    settingsGroupGraphics: 'Graphismes',
    settingsGroupSensitivity: 'Sensibilité',
    settingsGroupAudio: 'Audio',
    settingsGroupControls: 'Contrôles & HUD',
    settingsCopyBtn: 'Copier',
    settingsCopiedLabel: 'Copié',
    qaTitle: 'Espace Questions & Réponses',
    qaSubtitle: 'Posez vos questions sur les lieux cachés et consultez les réponses vérifiées',
    qaSearchPlaceholder: 'Rechercher dans les questions...',
    qaAskPlaceholder: 'Posez votre question ici...',
    qaAskBtn: 'Publier',
    qaAnswerPlaceholder: 'Votre réponse...',
    qaAnswerBtn: 'Répondre',
    qaHelpfulBtn: 'Utile',
    qaVerifiedBadge: 'Vérifiée',
    qaAiBadge: 'Assisté IA',
    qaEmpty: 'Aucune question pour le moment. Soyez le premier !',
    qaCooldownNotice: 'Veuillez patienter quelques secondes avant de publier.',
    failoverActiveNotice: 'Bascule automatique vers la carte locale haute résolution pour éviter toute erreur 404.',
    circuitSwitchNotice: 'Bascule silencieuse vers une source de secours fiable.',
    moderationPendingNotice: 'Lieu envoyé en file de révision intelligente (bord de carte ou description courte).',
    moderationVerifiedNotice: 'Lieu validé par le contrôle automatique et affiché sur la carte.',
  },
  es: {
    brandTitle: 'Atlas de Mapas Tácticos y Exploración',
    brandSubtitle: 'GTA 6 · Arma Reforger · RDR2 · Elden Ring',
    mapHubBtn: 'Centro Mapas',
    heroEyebrow: 'PLATAFORMA MULTIJUEGO · EXPLORACIÓN Y TÁCTICA',
    heroTitle: 'Descubre Secretos, Tesoros y Coordenadas Tácticas',
    heroSubtitle:
      'Plataforma unificada con mapas interactivos (GTA 6, RDR2, Elden Ring) y la calculadora balística aislada de Arma Reforger, con respaldo automático de fuentes y noticias en vivo.',
    enterPlatformBtn: 'Entrar y Explorar Mapas',
    resumeMapPrefix: 'Continuar:',
    quickJumpLabel: 'Acceso rápido:',
    gamesReadySuffix: 'JUEGOS LISTOS PARA EXPLORAR',
    heroCaption: 'Leonida 6 Regiones · Frontera · Tierras Intermedias · Everon',
    pillar1Title: 'Mapas Interactivos de Secretos',
    pillar1Desc: 'Explora las 6 regiones de Leonida en GTA 6 con guías y capturas junto a los mapas de RDR2 y Elden Ring.',
    pillar2Title: 'Calculadora Táctica Arma Reforger',
    pillar2Desc: 'Calculadora balística aislada para Everon, Arland y Kolguyev sin alterar los datos existentes.',
    pillar3Title: 'Rutas y Puntos de Explorador',
    pillar3Desc: 'Conecta de 3 a 5 hallazgos en una ruta numerada y gana puntos cuando los jugadores confirmen tus pines.',
    pillar4Title: 'Respaldo Automático y Confianza',
    pillar4Desc: 'Cambio silencioso entre fuentes de respaldo y eliminación automática de spam al llegar a -3 rechazos.',
    footerIsolationNote: 'Cada juego y mapa mantiene su almacenamiento estrictamente aislado.',
    ownerPanelLabel: 'Panel del Propietario',
    adminBtnLabel: 'Admin',
    newsSectionTitle: 'Últimas Noticias y Eventos',
    newsSectionSubtitle: 'Actualizaciones de mapas, nuevos secretos y eventos activos',
    newsAllGames: 'Todos los juegos',
    newsOpenMap: 'Abrir mapa',
    newsExternalLink: 'Detalles',
    newsEmpty: 'No hay noticias publicadas para este filtro.',
    newsAiTag: 'Resumen IA',
    topHomeAria: 'Inicio',
    topGamesBtn: 'Juegos',
    topSwitchHint: 'Cambiar juego o mapa',
    topSearchPlaceholder: 'Buscar ubicaciones...',
    topSearchMobilePlaceholder: 'Buscar lugares, pines...',
    topSearchNoResults: 'Sin resultados en este mapa',
    adLabel: 'Anuncio',
    adSponsoredDefault: 'Contenido patrocinado',
    adDismissAria: 'Cerrar anuncio',
    hubTitle: 'Centro de Juegos y Mapas',
    hubSubtitle: 'Elige un juego y un mapa para explorar o planificar',
    hubSignIn: 'Iniciar sesión',
    hubSignOut: 'Salir',
    hubClose: 'Cerrar',
    hubActiveLabel: 'Activo',
    hubSelectMap: 'Seleccionar mapa:',
    hubAddMap: 'Añadir mapa',
    hubNoMaps: 'Sin mapas disponibles todavía.',
    hubArmaMeta: 'Calculadora Táctica · 3 Terrenos',
    hubExploreMapsUnit: 'Mapas',
    hubMarkersUnit: 'pines',
    hubVerifiedUnit: 'verificados',
    hubSecretsUnit: 'secretos y tesoros',
    hubRoutesUnit: 'rutas',
    hubNewsTitle: 'Noticias y Eventos',
    explorePinsLabel: 'pines',
    exploreRoutesBtn: 'Rutas',
    exploreScoresBtn: 'Exploradores',
    exploreAddBtn: 'Añadir',
    exploreCancelBtn: 'Cancelar',
    exploreClickMapPrompt: 'Toca cualquier punto del mapa para colocar el pin',
    exploreFiltersLabel: 'Filtros',
    exploreFilterCategory: 'Categoría',
    exploreFilterStatus: 'Estado',
    exploreAllCategories: 'Todos',
    exploreAllStatuses: 'Todos',
    exploreStatusVerified: 'Verificado',
    exploreStatusPending: 'Pendiente',
    exploreStatusDisputed: 'En duda',
    exploreResetFilters: 'Restablecer',
    exploreStatusLoadingMap: 'Comprobando la mejor fuente del mapa...',
    exploreMapFallbackNotice: 'No se pudieron cargar las fuentes configuradas.',
    exploreIframeSubtitle: 'Mapa interactivo integrado con pines de la comunidad',
    exploreCommunityPinsBtn: 'Pines y Rutas',
    exploreOpenNewTab: 'Abrir aparte',
    exploreBlockedEmbedTitle: 'URL integrada bloqueada o no disponible',
    exploreCompanionTitle: 'Panel de Comunidad',
    exploreTabPins: 'Pines',
    exploreTabRoutes: 'Rutas',
    exploreTabScores: 'Puntos',
    exploreFormTitleLabel: 'Título del hallazgo...',
    exploreFormDescLabel: 'Descripción...',
    exploreFormGuideLabel: 'Cómo llegar (opcional)...',
    exploreFormImageLabel: 'URL de imagen (opcional)',
    exploreUploadThumb: 'Subir miniatura',
    exploreSaveBtn: 'Guardar punto',
    exploreRouteCreateBtn: 'Crear ruta (3–5 puntos)',
    exploreRouteNeed3: 'Añade al menos 3 pines para crear una ruta',
    exploreRouteTitlePlaceholder: 'Nombre de la ruta...',
    exploreRouteDescPlaceholder: 'Descripción breve...',
    exploreRoutePickMarkers: 'Elige de 3 a 5 pines en orden:',
    exploreRouteSaveBtn: 'Guardar ruta',
    exploreRouteEmpty: 'Aún no hay rutas en este mapa.',
    explorePointsTitle: 'Tabla de Exploradores',
    explorePointsRules: 'Gana 10 pts por pin verificado (5+ votos), 2 pts por pin activo y 1 pt por consejo.',
    explorePointsUnit: 'pts',
    exploreTipsPlaceholder: 'Añadir un consejo rápido...',
    exploreTipsSend: 'Enviar',
    exploreHowToReach: 'Cómo llegar',
    explorePinnedLabel: 'Fijado',
    exploreDeleteConfirm: 'Confirmar',
    exploreDeleteBtn: 'Eliminar',
    exploreWaitPrefix: 'Espera',
    exploreWaitSuffix: 's',
    exploreSignInAction: 'Inicia sesión con Google para guardar en la nube',
    noMapTitle: 'Sin mapa activo',
    noMapDesc: 'Este juego aún no tiene mapas de exploración.',
    addFirstMap: 'Añadir mapa',
    dismissLabel: 'Cerrar',
    signInError: 'No se pudo iniciar sesión con Google.',
    qcTitle: 'Control Rápido',
    qcDisplayModesTitle: '1. Modos de Vista',
    qcFullViewBtn: 'Vista Completa',
    qcCleanMapBtn: 'Mapa Limpio',
    qcRestoreDefaultBtn: 'Restaurar',
    qcRestoreConfirmPrompt: '¿Confirmar?',
    qcYes: 'Sí',
    qcCancel: 'Cancelar',
    qcToolsTitle: '2. Herramientas Rápidas',
    qcReferenceLabel: 'Referencia y Ayuda:',
    qcFilterMarkersBtn: 'Filtrar Pines',
    qcDistanceRulerBtn: 'Regla Distancia',
    qcCenterMapBtn: 'Centrar Mapa',
    qcMyMarkersBtn: 'Mis Pines',
    qcRoutesToolBtn: 'Rutas',
    qcExplorersToolBtn: 'Exploradores',
    qcCompanionToolBtn: 'Panel Social',
    qcCustomizeTitle: '3. Personalización',
    qcGroupMapElements: 'A. Mapa y Navegación',
    qcGroupBarsPanels: 'B. Barras y Paneles',
    qcGroupButtonPos: 'C. Posición del Botón',
    qcSavedFooterNote: 'Ajustes guardados automáticamente en el navegador',
    qcShowTopBar: 'Barra Superior',
    qcShowFilterBar: 'Barra de Filtros y Rutas',
    qcShowRoutesBar: 'Barra de Ruta Activa',
    qcShowZoomControls: 'Controles de Zoom',
    qcShowBottomBar: 'Controles Inferiores',
    qcShowCompanionDrawer: 'Panel Lateral',
    qcPosTopRight: 'Sup. Derecha',
    qcPosTopLeft: 'Sup. Izquierda',
    qcPosBottomRight: 'Inf. Derecha',
    qcPosBottomLeft: 'Inf. Izquierda',
    qcRulerPromptFirst: 'Haz clic en el mapa para fijar el primer punto',
    qcRulerPromptSecond: 'Haz clic para medir la distancia al segundo punto',
    qcRulerResultLabel: 'Distancia medida:',
    qcRulerClear: 'Borrar regla',
    qcMyMarkersActiveBadge: 'Solo mis pines guardados',
    genreAll: 'Todos',
    genreOpenWorld: 'Mundo Abierto',
    genreActionRpg: 'Acción RPG',
    genreSurvivalClassic: 'Supervivencia y Clásicos',
    portalTabMaps: 'Mapas',
    portalTabSecrets: 'Secretos y Tesoros',
    portalTabSettings: 'Ajustes y Rendimiento',
    portalTabNews: 'Noticias',
    portalTabQa: 'Preguntas y Respuestas',
    secretsTitle: 'Secretos y Tesoros Verificados',
    secretsSubtitle: 'Guías de desbloqueo con salto directo al punto exacto del mapa interactivo',
    secretsSearchPlaceholder: 'Buscar secreto, vehículo o tesoro...',
    secretsDifficultyAll: 'Todos',
    secretsDifficultyEasy: 'Fácil',
    secretsDifficultyMedium: 'Medio',
    secretsDifficultyHard: 'Difícil',
    secretsViewOnMap: 'Ver en mapa',
    secretsUnlockSteps: 'Pasos para acceder',
    secretsEmpty: 'No hay secretos que coincidan con el filtro.',
    secretsVerifiedTag: 'Verificado',
    secretsWhatsHere: 'Qué hay aquí',
    secretsCategoryAll: 'Todos',
    newsReadBrief: 'Resumen rápido',
    newsGoToSecrets: 'Ver Secretos y Vehículos',
    newsHeadlinesTitle: 'Titulares',
    newsPauseScroll: 'Pausar desplazamiento',
    newsResumeScroll: 'Reanudar desplazamiento',
    settingsTitle: 'Ajustes Recomendados y Rendimiento',
    settingsSubtitle: 'Perfiles optimizados para máximo FPS, mejor calidad visual, consola o PC básico',
    settingsPresetMaxFps: 'Máximo FPS',
    settingsPresetBestVisuals: 'Calidad Máxima',
    settingsPresetConsole: 'Consola',
    settingsPresetLowSpec: 'PC Básico',
    settingsGroupGraphics: 'Gráficos',
    settingsGroupSensitivity: 'Sensibilidad',
    settingsGroupAudio: 'Audio',
    settingsGroupControls: 'Controles y HUD',
    settingsCopyBtn: 'Copiar',
    settingsCopiedLabel: 'Copiado',
    qaTitle: 'Preguntas y Respuestas',
    qaSubtitle: 'Pregunta sobre lugares secretos o ajustes y consulta respuestas verificadas',
    qaSearchPlaceholder: 'Buscar preguntas y respuestas...',
    qaAskPlaceholder: 'Escribe tu pregunta aquí...',
    qaAskBtn: 'Publicar pregunta',
    qaAnswerPlaceholder: 'Escribe una respuesta útil...',
    qaAnswerBtn: 'Responder',
    qaHelpfulBtn: 'Útil',
    qaVerifiedBadge: 'Verificada',
    qaAiBadge: 'Asistido por IA',
    qaEmpty: 'Aún no hay preguntas para este juego. ¡Sé el primero!',
    qaCooldownNotice: 'Espera unos segundos antes de volver a publicar.',
    failoverActiveNotice: 'Cambio automático a mapa interactivo local para garantizar cero errores 404.',
    circuitSwitchNotice: 'Cambio silencioso a una fuente de respaldo fiable.',
    moderationPendingNotice: 'Ubicación enviada a revisión inteligente (borde del mapa o descripción breve).',
    moderationVerifiedNotice: 'La ubicación pasó el control automático y ya es visible en el mapa.',
  },
  tr: {
    brandTitle: 'Atlas Taktik ve Keşif Haritaları',
    brandSubtitle: 'GTA 6 · Arma Reforger · RDR2 · Elden Ring',
    mapHubBtn: 'Harita Merkezi',
    heroEyebrow: 'ÇOKLU OYUN KEŞİF VE TAKTİK PLATFORMU',
    heroTitle: 'Gizemleri, Hazineleri ve Taktik Koordinatları Keşfet',
    heroSubtitle:
      'GTA 6, RDR2 ve Elden Ring etkileşimli keşif haritalarını izole Arma Reforger havan hesaplayıcısı, otomatik yedek kaynak geçişi ve güncel oyun haberleriyle birleştiren platform.',
    enterPlatformBtn: 'Platforma Gir ve Haritaları Aç',
    resumeMapPrefix: 'Devam Et:',
    quickJumpLabel: 'Hızlı Geçiş:',
    gamesReadySuffix: 'OYUN KEŞFE HAZIR',
    heroCaption: 'Leonida 6 Bölge · Frontier · Lands Between · Everon',
    pillar1Title: 'Etkileşimli Keşif Haritaları',
    pillar1Desc: 'GTA 6 Leonida’nın 6 bölgesini erişim rehberleri ve görsellerle, RDR2 ve Elden Ring haritalarıyla birlikte keşfedin.',
    pillar2Title: 'Arma Reforger Taktik FCS',
    pillar2Desc: 'Everon, Arland ve Kolguyev için mevcut verileri koruyan tamamen izole balistik hesaplayıcı.',
    pillar3Title: 'Keşif Rotaları ve Kâşif Puanı',
    pillar3Desc: '3–5 noktayı numaralı bir rotada birleştirin ve oyuncular işaretlerinizi doğruladıkça puan kazanın.',
    pillar4Title: 'Otomatik Yedekleme ve Güven',
    pillar4Desc: 'Kaynak başarısız olduğunda sessiz yedek geçiş ve -3 olumsuz oyda otomatik spam temizliği.',
    footerIsolationNote: 'Her oyun ve harita verisi tamamen izole şekilde saklanır.',
    ownerPanelLabel: 'Yönetici Paneli',
    adminBtnLabel: 'Yönetici',
    newsSectionTitle: 'Son Oyun Haberleri ve Etkinlikler',
    newsSectionSubtitle: 'Yeni harita güncellemeleri, gizli noktalar ve güncel etkinlikler',
    newsAllGames: 'Tüm Oyunlar',
    newsOpenMap: 'Haritayı Aç',
    newsExternalLink: 'Detaylar',
    newsEmpty: 'Bu filtre için henüz yayınlanmış haber yok.',
    newsAiTag: 'YZ Özeti',
    topHomeAria: 'Ana Sayfa',
    topGamesBtn: 'Oyunlar',
    topSwitchHint: 'Oyun veya harita değiştir',
    topSearchPlaceholder: 'Konum veya işaret ara...',
    topSearchMobilePlaceholder: 'Yer veya işaret ara...',
    topSearchNoResults: 'Bu haritada eşleşen konum yok',
    adLabel: 'Reklam',
    adSponsoredDefault: 'Sponsorlu İçerik',
    adDismissAria: 'Reklamı kapat',
    hubTitle: 'Oyun ve Harita Merkezi',
    hubSubtitle: 'Keşfetmek veya taktik planlamak için oyun ve harita seçin',
    hubSignIn: 'Giriş Yap',
    hubSignOut: 'Çıkış',
    hubClose: 'Kapat',
    hubActiveLabel: 'Aktif',
    hubSelectMap: 'Harita Seçin:',
    hubAddMap: 'Harita Ekle',
    hubNoMaps: 'Henüz harita yok.',
    hubArmaMeta: 'Taktik Topçu FCS · 3 Harita',
    hubExploreMapsUnit: 'Keşif Haritası',
    hubMarkersUnit: 'işaret',
    hubVerifiedUnit: 'onaylı',
    hubSecretsUnit: 'sır ve hazine',
    hubRoutesUnit: 'rota',
    hubNewsTitle: 'Son Haberler ve Etkinlikler',
    explorePinsLabel: 'işaret',
    exploreRoutesBtn: 'Rotalar',
    exploreScoresBtn: 'Kâşifler',
    exploreAddBtn: 'Nokta Ekle',
    exploreCancelBtn: 'İptal',
    exploreClickMapPrompt: 'İşaret koymak için haritada bir yere dokunun',
    exploreFiltersLabel: 'Filtre',
    exploreFilterCategory: 'Kategori',
    exploreFilterStatus: 'Durum',
    exploreAllCategories: 'Tümü',
    exploreAllStatuses: 'Tümü',
    exploreStatusVerified: 'Onaylı',
    exploreStatusPending: 'Beklemede',
    exploreStatusDisputed: 'Şüpheli',
    exploreResetFilters: 'Sıfırla',
    exploreStatusLoadingMap: 'En iyi harita kaynağı kontrol ediliyor...',
    exploreMapFallbackNotice: 'Yapılandırılan harita kaynakları yüklenemedi.',
    exploreIframeSubtitle: 'Topluluk işaretleriyle güvenli harita görünümü',
    exploreCommunityPinsBtn: 'Topluluk Noktaları',
    exploreOpenNewTab: 'Yeni Sekmede Aç',
    exploreBlockedEmbedTitle: 'Gömülü harita bağlantısı yüklenemedi',
    exploreCompanionTitle: 'Topluluk ve Keşif Paneli',
    exploreTabPins: 'Noktalar',
    exploreTabRoutes: 'Rotalar',
    exploreTabScores: 'Puanlar',
    exploreFormTitleLabel: 'Keşif başlığı...',
    exploreFormDescLabel: 'Açıklama...',
    exploreFormGuideLabel: 'Nasıl ulaşılır (isteğe bağlı)...',
    exploreFormImageLabel: 'Görsel URL (isteğe bağlı)',
    exploreUploadThumb: 'Küçük Resim Yükle',
    exploreSaveBtn: 'Noktayı Kaydet',
    exploreRouteCreateBtn: 'Rota Oluştur (3–5 nokta)',
    exploreRouteNeed3: 'Rota için en az 3 işaret ekleyin',
    exploreRouteTitlePlaceholder: 'Rota adı...',
    exploreRouteDescPlaceholder: 'Kısa açıklama...',
    exploreRoutePickMarkers: 'Sırayla 3–5 işaret seçin:',
    exploreRouteSaveBtn: 'Rotayı Kaydet',
    exploreRouteEmpty: 'Henüz keşif rotası eklenmedi.',
    explorePointsTitle: 'Kâşif Sıralaması',
    explorePointsRules: 'Onaylı işaret başına 10 puan (5+ oy), aktif işaret başına 2 puan ve ipucu başına 1 puan.',
    explorePointsUnit: 'puan',
    exploreTipsPlaceholder: 'Kısa bir ipucu ekle...',
    exploreTipsSend: 'Gönder',
    exploreHowToReach: 'Ulaşım Rehberi',
    explorePinnedLabel: 'Sabit',
    exploreDeleteConfirm: 'Silmeyi Onayla',
    exploreDeleteBtn: 'Sil',
    exploreWaitPrefix: 'Bekle',
    exploreWaitSuffix: 'sn',
    exploreSignInAction: 'Buluta kaydetmek için Google ile giriş yapın',
    noMapTitle: 'Aktif Harita Yok',
    noMapDesc: 'Bu oyuna henüz harita eklenmemiş.',
    addFirstMap: 'İlk Haritayı Ekle',
    dismissLabel: 'Kapat',
    signInError: 'Google ile giriş yapılamadı.',
    qcTitle: 'Hızlı Kontrol',
    qcDisplayModesTitle: '1. Hızlı Görünüm Modları',
    qcFullViewBtn: 'Tam Görünüm',
    qcCleanMapBtn: 'Temiz Harita',
    qcRestoreDefaultBtn: 'Varsayılana Dön',
    qcRestoreConfirmPrompt: 'Sıfırlansın mı?',
    qcYes: 'Evet',
    qcCancel: 'İptal',
    qcToolsTitle: '2. Anlık Görev Araçları',
    qcReferenceLabel: 'Referans ve Yardım:',
    qcFilterMarkersBtn: 'İşaret Filtresi',
    qcDistanceRulerBtn: 'Mesafe Cetveli',
    qcCenterMapBtn: 'Haritayı Ortala',
    qcMyMarkersBtn: 'Kayıtlı İşaretlerim',
    qcRoutesToolBtn: 'Rotalar',
    qcExplorersToolBtn: 'Kâşifler',
    qcCompanionToolBtn: 'Topluluk Paneli',
    qcCustomizeTitle: '3. Arayüz Özelleştirme',
    qcGroupMapElements: 'A. Harita ve Navigasyon',
    qcGroupBarsPanels: 'B. Çubuklar ve Paneller',
    qcGroupButtonPos: 'C. Menü Düğmesi Konumu',
    qcSavedFooterNote: 'Ayarlar tarayıcıda otomatik kaydedilir',
    qcShowTopBar: 'Üst Cam Çubuk',
    qcShowFilterBar: 'Filtre ve Rota Çubuğu',
    qcShowRoutesBar: 'Aktif Rota Çubuğu',
    qcShowZoomControls: 'Yakınlaştırma Düğmeleri',
    qcShowBottomBar: 'Alt Ekleme/Sıfırlama Çubuğu',
    qcShowCompanionDrawer: 'Topluluk Yan Paneli',
    qcPosTopRight: 'Sağ Üst',
    qcPosTopLeft: 'Sol Üst',
    qcPosBottomRight: 'Sağ Alt',
    qcPosBottomLeft: 'Sol Alt',
    qcRulerPromptFirst: 'İlk ölçüm noktası için haritaya dokunun',
    qcRulerPromptSecond: 'İkinci noktaya olan mesafeyi ölçmek için dokunun',
    qcRulerResultLabel: 'Ölçülen Mesafe:',
    qcRulerClear: 'Cetveli Temizle',
    qcMyMarkersActiveBadge: 'Yalnızca Kayıtlı İşaretlerim',
    genreAll: 'Tüm Oyunlar',
    genreOpenWorld: 'Açık Dünya',
    genreActionRpg: 'Aksiyon RPG',
    genreSurvivalClassic: 'Hayatta Kalma & Klasik',
    portalTabMaps: 'Haritalar',
    portalTabSecrets: 'Sırlar ve Hazineler',
    portalTabSettings: 'Ayarlar ve Performans',
    portalTabNews: 'Oyun Haberleri',
    portalTabQa: 'Soru & Cevap',
    secretsTitle: 'Doğrulanmış Sırlar ve Hazineler',
    secretsSubtitle: 'Doğrudan etkileşimli harita koordinatına odaklanan erişim rehberleri',
    secretsSearchPlaceholder: 'Sır, nadir araç veya hazine ara...',
    secretsDifficultyAll: 'Tümü',
    secretsDifficultyEasy: 'Kolay',
    secretsDifficultyMedium: 'Orta',
    secretsDifficultyHard: 'Zor',
    secretsViewOnMap: 'Haritada Gör',
    secretsUnlockSteps: 'Erişim Adımları',
    secretsEmpty: 'Mevcut filtreye uyan sır bulunamadı.',
    secretsVerifiedTag: 'Doğrulandı',
    secretsWhatsHere: 'Burada Ne Var?',
    secretsCategoryAll: 'Tüm Türler',
    newsReadBrief: 'Hızlı Özet',
    newsGoToSecrets: 'Sırlar ve Araçları Aç',
    newsHeadlinesTitle: 'Haber Başlıkları',
    newsPauseScroll: 'Kaydırmayı duraklat',
    newsResumeScroll: 'Kaydırmayı sürdür',
    settingsTitle: 'Önerilen Ayarlar ve Performans',
    settingsSubtitle: 'Maksimum FPS, en yüksek görsel kalite, konsol veya düşük sistem için hazır profiller',
    settingsPresetMaxFps: 'Maksimum FPS',
    settingsPresetBestVisuals: 'En İyi Görsel',
    settingsPresetConsole: 'Konsol',
    settingsPresetLowSpec: 'Düşük Sistem',
    settingsGroupGraphics: 'Grafikler',
    settingsGroupSensitivity: 'Hassasiyet ve Nişan',
    settingsGroupAudio: 'Ses',
    settingsGroupControls: 'Kontroller ve HUD',
    settingsCopyBtn: 'Kopyala',
    settingsCopiedLabel: 'Kopyalandı',
    qaTitle: 'Topluluk Soru & Cevap Merkezi',
    qaSubtitle: 'Gizli noktalar veya ayarlar hakkında soru sorun ve doğrulanmış yanıtları inceleyin',
    qaSearchPlaceholder: 'Soru ve cevaplarda ara...',
    qaAskPlaceholder: 'Bu oyun hakkında sorunuzu yazın...',
    qaAskBtn: 'Soru Gönder',
    qaAnswerPlaceholder: 'Faydalı bir yanıt yazın...',
    qaAnswerBtn: 'Yanıtla',
    qaHelpfulBtn: 'Faydalı',
    qaVerifiedBadge: 'Doğrulanmış Yanıt',
    qaAiBadge: 'YZ Destekli',
    qaEmpty: 'Bu oyun için henüz soru yok. İlk soruyu siz sorun!',
    qaCooldownNotice: 'Yeni soru göndermeden önce birkaç saniye bekleyin.',
    failoverActiveNotice: '404 hatasını önlemek için yüksek çözünürlüklü yerel etkileşimli haritaya geçildi.',
    circuitSwitchNotice: 'Yedek kaynağa sessizce geçildi.',
    moderationPendingNotice: 'Nokta akıllı inceleme kuyruğuna alındı (harita kenarı veya kısa açıklama).',
    moderationVerifiedNotice: 'Nokta otomatik kalite kontrolünden geçti ve haritada yayında.',
  },
  ru: {
    brandTitle: 'Атлас игровых карт',
    brandSubtitle: 'GTA 6 · Arma Reforger · RDR2 · Elden Ring',
    mapHubBtn: 'Центр карт',
    heroEyebrow: 'МУЛЬТИИГРОВАЯ ПЛАТФОРМА · КАРТЫ И ТАКТИКА',
    heroTitle: 'Открывайте секреты, сокровища и точные координаты',
    heroSubtitle:
      'Единая платформа интерактивных карт открытого мира (GTA 6, RDR2, Elden Ring) и изолированный баллистический калькулятор Arma Reforger с резервированием источников и лентами новостей.',
    enterPlatformBtn: 'Открыть платформу и карты',
    resumeMapPrefix: 'Продолжить:',
    quickJumpLabel: 'Быстрый переход:',
    gamesReadySuffix: 'ИГР ГОТОВЫ К ИССЛЕДОВАНИЮ',
    heroCaption: 'Leonida 6 регионов · Frontier · Междуземье · Everon',
    pillar1Title: 'Интерактивные карты секретов',
    pillar1Desc: 'Исследуйте все 6 регионов Leonida в GTA 6 с гайдами доступа, а также карты RDR2 и Elden Ring.',
    pillar2Title: 'Тактический FCS Arma Reforger',
    pillar2Desc: 'Полностью изолированный миномётный баллистический калькулятор для Everon, Arland и Kolguyev.',
    pillar3Title: 'Маршруты и очки исследователя',
    pillar3Desc: 'Связывайте от 3 до 5 находок в пронумерованный маршрут и получайте баллы при подтверждении игроками.',
    pillar4Title: 'Авторезерв и антиспам',
    pillar4Desc: 'Бесшовное переключение на резервные источники карт и автоматическое удаление спама при -3 отзывах.',
    footerIsolationNote: 'Данные каждой игры и карты хранятся полностью изолированно.',
    ownerPanelLabel: 'Панель владельца',
    adminBtnLabel: 'Админ',
    newsSectionTitle: 'Последние новости и события',
    newsSectionSubtitle: 'Обновления карт, найденные секреты и игровые события',
    newsAllGames: 'Все игры',
    newsOpenMap: 'Открыть карту',
    newsExternalLink: 'Подробнее',
    newsEmpty: 'Для этого фильтра пока нет новостей.',
    newsAiTag: 'Кратко',
    topHomeAria: 'Главная страница',
    topGamesBtn: 'Игры',
    topSwitchHint: 'Сменить игру или карту',
    topSearchPlaceholder: 'Быстрый поиск мест...',
    topSearchMobilePlaceholder: 'Поиск мест, меток...',
    topSearchNoResults: 'Совпадений на этой карте не найдено',
    adLabel: 'Реклама',
    adSponsoredDefault: 'Рекомендуемый контент',
    adDismissAria: 'Скрыть объявление',
    hubTitle: 'Каталог игр и карт',
    hubSubtitle: 'Выберите игру и карту для исследования или тактического планирования',
    hubSignIn: 'Войти',
    hubSignOut: 'Выйти',
    hubClose: 'Закрыть',
    hubActiveLabel: 'Активно',
    hubSelectMap: 'Выберите карту:',
    hubAddMap: 'Добавить карту',
    hubNoMaps: 'Карты пока не добавлены.',
    hubArmaMeta: 'Тактический FCS · 3 карты',
    hubExploreMapsUnit: 'Карты',
    hubMarkersUnit: 'меток',
    hubVerifiedUnit: 'проверено',
    hubSecretsUnit: 'секретов',
    hubRoutesUnit: 'маршрутов',
    hubNewsTitle: 'Свежие новости и события',
    explorePinsLabel: 'меток',
    exploreRoutesBtn: 'Маршруты',
    exploreScoresBtn: 'Исследователи',
    exploreAddBtn: 'Добавить точку',
    exploreCancelBtn: 'Отмена',
    exploreClickMapPrompt: 'Нажмите на любую точку карты, чтобы поставить метку',
    exploreFiltersLabel: 'Фильтры',
    exploreFilterCategory: 'Категория',
    exploreFilterStatus: 'Статус',
    exploreAllCategories: 'Все',
    exploreAllStatuses: 'Все',
    exploreStatusVerified: 'Проверено',
    exploreStatusPending: 'На проверке',
    exploreStatusDisputed: 'Спорно',
    exploreResetFilters: 'Сбросить',
    exploreStatusLoadingMap: 'Подбор лучшего источника карты...',
    exploreMapFallbackNotice: 'Внешние источники карты временно недоступны — активна координатная сетка.',
    exploreIframeSubtitle: 'Встроенная интерактивная карта с метками сообщества',
    exploreCommunityPinsBtn: 'Метки сообщества',
    exploreOpenNewTab: 'Открыть отдельно',
    exploreBlockedEmbedTitle: 'Встроенная ссылка недоступна в браузере',
    exploreCompanionTitle: 'Панель сообщества',
    exploreTabPins: 'Метки',
    exploreTabRoutes: 'Маршруты',
    exploreTabScores: 'Рейтинг',
    exploreFormTitleLabel: 'Название находки...',
    exploreFormDescLabel: 'Описание...',
    exploreFormGuideLabel: 'Как добраться (необязательно)...',
    exploreFormImageLabel: 'URL изображения (необязательно)',
    exploreUploadThumb: 'Загрузить миниатюру',
    exploreSaveBtn: 'Сохранить точку',
    exploreRouteCreateBtn: 'Создать маршрут (3–5 точек)',
    exploreRouteNeed3: 'Добавьте минимум 3 метки для маршрута',
    exploreRouteTitlePlaceholder: 'Название маршрута...',
    exploreRouteDescPlaceholder: 'Краткое описание...',
    exploreRoutePickMarkers: 'Выберите 3–5 точек по порядку:',
    exploreRouteSaveBtn: 'Сохранить маршрут',
    exploreRouteEmpty: 'На этой карте пока нет маршрутов.',
    explorePointsTitle: 'Рейтинг исследователей',
    explorePointsRules: '10 баллов за проверенную метку (5+ голосов), 2 балла за активную точку и 1 за совет.',
    explorePointsUnit: 'баллов',
    exploreTipsPlaceholder: 'Добавить совет...',
    exploreTipsSend: 'Отправить',
    exploreHowToReach: 'Как добраться',
    explorePinnedLabel: 'Закреплено',
    exploreDeleteConfirm: 'Подтвердить удаление',
    exploreDeleteBtn: 'Удалить',
    exploreWaitPrefix: 'Подождите',
    exploreWaitSuffix: 'с',
    exploreSignInAction: 'Войдите через Google для облачного сохранения',
    noMapTitle: 'Нет активной карты',
    noMapDesc: 'Для этой игры ещё не добавлены карты.',
    addFirstMap: 'Добавить первую карту',
    dismissLabel: 'Закрыть',
    signInError: 'Не удалось войти через Google.',
    qcTitle: 'Быстрое управление',
    qcDisplayModesTitle: '1. Режимы просмотра',
    qcFullViewBtn: 'Полный вид',
    qcCleanMapBtn: 'Чистая карта',
    qcRestoreDefaultBtn: 'По умолчанию',
    qcRestoreConfirmPrompt: 'Сбросить?',
    qcYes: 'Да',
    qcCancel: 'Отмена',
    qcToolsTitle: '2. Быстрые инструменты',
    qcReferenceLabel: 'Справка:',
    qcFilterMarkersBtn: 'Фильтр меток',
    qcDistanceRulerBtn: 'Линейка',
    qcCenterMapBtn: 'Центрировать',
    qcMyMarkersBtn: 'Мои метки',
    qcRoutesToolBtn: 'Маршруты',
    qcExplorersToolBtn: 'Рейтинг',
    qcCompanionToolBtn: 'Сообщество',
    qcCustomizeTitle: '3. Настройка интерфейса',
    qcGroupMapElements: 'А. Карта и навигация',
    qcGroupBarsPanels: 'Б. Панели и инструменты',
    qcGroupButtonPos: 'В. Позиция кнопки',
    qcSavedFooterNote: 'Настройки сохраняются локально',
    qcShowTopBar: 'Верхняя панель',
    qcShowFilterBar: 'Панель фильтров',
    qcShowRoutesBar: 'Панель маршрутов',
    qcShowZoomControls: 'Кнопки масштаба',
    qcShowBottomBar: 'Нижние элементы',
    qcShowCompanionDrawer: 'Боковая панель',
    qcPosTopRight: 'Сверху справа',
    qcPosTopLeft: 'Сверху слева',
    qcPosBottomRight: 'Снизу справа',
    qcPosBottomLeft: 'Снизу слева',
    qcRulerPromptFirst: 'Нажмите на карту для первой точки измерения',
    qcRulerPromptSecond: 'Нажмите на вторую точку для расчёта дистанции',
    qcRulerResultLabel: 'Дистанция:',
    qcRulerClear: 'Очистить',
    qcMyMarkersActiveBadge: 'Только мои метки',
    genreAll: 'Все игры',
    genreOpenWorld: 'Открытый мир',
    genreActionRpg: 'Экшен RPG',
    genreSurvivalClassic: 'Выживание и классика',
    portalTabMaps: 'Интерактивные карты',
    portalTabSecrets: 'Секреты и сокровища',
    portalTabSettings: 'Настройки и FPS',
    portalTabNews: 'Новости игры',
    portalTabQa: 'Вопросы и ответы',
    secretsTitle: 'Проверенные секреты и сокровища',
    secretsSubtitle: 'Пошаговые руководства с мгновенным переходом на карту',
    secretsSearchPlaceholder: 'Поиск секрета, оружия или транспорта...',
    secretsDifficultyAll: 'Все',
    secretsDifficultyEasy: 'Легко',
    secretsDifficultyMedium: 'Средне',
    secretsDifficultyHard: 'Сложно',
    secretsViewOnMap: 'Показать на карте',
    secretsUnlockSteps: 'Как открыть и добраться',
    secretsEmpty: 'Секретов по вашему запросу не найдено.',
    secretsVerifiedTag: 'Проверено',
    secretsWhatsHere: 'Что здесь находится',
    secretsCategoryAll: 'Все типы',
    newsReadBrief: 'Краткий обзор',
    newsGoToSecrets: 'Открыть секреты и транспорт',
    newsHeadlinesTitle: 'Заголовки новостей',
    newsPauseScroll: 'Пауза',
    newsResumeScroll: 'Продолжить',
    settingsTitle: 'Оптимальные настройки и FPS',
    settingsSubtitle: 'Профили для максимального FPS, графики, консолей и слабых ПК',
    settingsPresetMaxFps: 'Макс. FPS',
    settingsPresetBestVisuals: 'Макс. графика',
    settingsPresetConsole: 'Консоли',
    settingsPresetLowSpec: 'Слабый ПК',
    settingsGroupGraphics: 'Графика',
    settingsGroupSensitivity: 'Чувствительность',
    settingsGroupAudio: 'Звук',
    settingsGroupControls: 'Управление и HUD',
    settingsCopyBtn: 'Копировать',
    settingsCopiedLabel: 'Скопировано',
    qaTitle: 'Вопросы и ответы игроков',
    qaSubtitle: 'Задавайте вопросы по тайникам и просматривайте проверенные ответы',
    qaSearchPlaceholder: 'Поиск по вопросам...',
    qaAskPlaceholder: 'Задайте вопрос об этой игре...',
    qaAskBtn: 'Отправить',
    qaAnswerPlaceholder: 'Напишите ответ...',
    qaAnswerBtn: 'Ответить',
    qaHelpfulBtn: 'Полезно',
    qaVerifiedBadge: 'Проверено',
    qaAiBadge: 'Проверено ИИ',
    qaEmpty: 'Пока нет вопросов. Задайте первый!',
    qaCooldownNotice: 'Подождите несколько секунд перед следующим вопросом.',
    failoverActiveNotice: 'Выполнено переключение на локальную карту для стабильной работы.',
    circuitSwitchNotice: 'Выполнен тихий переход на резервный источник.',
    moderationPendingNotice: 'Точка отправлена на умную проверку.',
    moderationVerifiedNotice: 'Точка прошла автоматическую проверку и опубликована на карте.',
  },
};

export function getPlatformText(locale: PlatformLocale): PlatformStrings {
  return PLATFORM_TRANSLATIONS[locale] || PLATFORM_TRANSLATIONS.en;
}
