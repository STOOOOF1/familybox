-- يمكن إضافة عضو قبل معرفة جواله (لتجهيز الأرصدة الافتتاحية)؛ رمز الدعوة يتطلب الجوال
alter table public.members drop constraint if exists members_phone_required;
