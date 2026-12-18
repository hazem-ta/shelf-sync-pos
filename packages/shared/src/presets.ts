import type { BusinessPreset, PrintFormat } from './enums';

export interface BusinessPresetDefinition {
  id: BusinessPreset;
  labelAr: string;
  descriptionAr: string;
  defaultUnits: readonly string[];
  defaultCategories: readonly string[];
  defaultPrintFormat: PrintFormat;
}

export const BUSINESS_PRESET_DEFINITIONS: Record<
  BusinessPreset,
  BusinessPresetDefinition
> = {
  general_retail: {
    id: 'general_retail',
    labelAr: 'محل تجزئة عام',
    descriptionAr: 'مناسب للمحلات المتنوعة والمتاجر اليومية بوحدات قياس مرنة.',
    defaultUnits: ['قطعة', 'علبة', 'كرتونة', 'دستة'],
    defaultCategories: ['عام', 'إكسسوارات', 'مستلزمات'],
    defaultPrintFormat: 'thermal_80mm',
  },
  electrical_hardware: {
    id: 'electrical_hardware',
    labelAr: 'أدوات كهربائية وسباكة وحدائد',
    descriptionAr: 'يدعم البيع بالمتر واللفة والقطعة مع كشوف حسابات العملاء والموردين.',
    defaultUnits: ['قطعة', 'متر', 'لفة', 'علبة', 'كرتونة', 'دستة', 'باكتة'],
    defaultCategories: ['أسلاك وكابلات', 'إضاءة ولمبات', 'مفاتيح وبرايز', 'مستلزمات تركيب'],
    defaultPrintFormat: 'a4',
  },
  mini_market: {
    id: 'mini_market',
    labelAr: 'سوبرماركت / ميني ماركت',
    descriptionAr: 'نقطة بيع سريعة بالباركود وإيصال 80mm ووحدات العبوات والكراتين.',
    defaultUnits: ['قطعة', 'علبة', 'كيس', 'زجاجة', 'كرتونة', 'شرنك'],
    defaultCategories: ['مواد غذائية', 'مشروبات', 'منظفات', 'ألبان وأجبان'],
    defaultPrintFormat: 'thermal_80mm',
  },
  clothing_footwear: {
    id: 'clothing_footwear',
    labelAr: 'ملابس وأحذية',
    descriptionAr: 'مناسب لمحلات الأزياء والأحذية مع طباعة فواتير سريعة.',
    defaultUnits: ['قطعة', 'طقم', 'زوج', 'دستة'],
    defaultCategories: ['رجالي', 'حريمي', 'أطفال', 'أحذية وإكسسوارات'],
    defaultPrintFormat: 'thermal_80mm',
  },
  wholesale_distribution: {
    id: 'wholesale_distribution',
    labelAr: 'جملة وتوزيع',
    descriptionAr: 'يركز على البيع بالكرتونة والآجل وكشوف الحسابات المطبوعة A4.',
    defaultUnits: ['قطعة', 'علبة', 'دستة', 'كرتونة', 'شكارة', 'بالتة'],
    defaultCategories: ['جملة', 'توزيع', 'عروض'],
    defaultPrintFormat: 'a4',
  },
};
