function row(zh: string, es: string, ja: string, ar: string, fr: string, de: string) {
  return { zh, es, ja, ar, fr, de }
}

export const monitorTranslations = {
  'Official posting check': row('官网职位核验', 'Verificar oferta oficial', '公式求人の確認', 'التحقق من الإعلان الرسمي', 'Vérifier l’offre officielle', 'Offizielle Ausschreibung prüfen'),
  'Enter a URL or paste the company and title or requisition ID. Restricted sites are not read. A match does not prove hiring intent.': row(
    '输入链接，或粘贴公司名及职位名称或招聘编号。不读取受限网站。匹配到官网职位不代表公司有实际招聘意向。',
    'Introduce una URL o pega la empresa y el puesto o el ID de vacante. No se leen sitios restringidos. Una coincidencia no demuestra intención de contratar.',
    'URL、または会社名と職種か求人番号を入力してください。制限サイトにはアクセスしません。一致しても採用意思の証明にはなりません。',
    'أدخل الرابط أو الصق اسم الشركة والمسمى أو رقم الشاغر. لا نقرأ المواقع المقيدة. التطابق لا يثبت نية التوظيف.',
    'Saisissez une URL ou collez l’entreprise et le poste ou sa référence. Les sites restreints ne sont pas consultés. Une correspondance ne prouve pas l’intention de recruter.',
    'URL oder Firma und Stellentitel bzw. Stellen-ID eingeben. Zugriffsbeschränkte Seiten werden nicht gelesen. Ein Treffer belegt keine Einstellungsabsicht.'),
  'Checks enabled employer boards. With a Brave key, job details are also used for web search.': row(
    '核对已启用的公司招聘平台。如果已配置 Brave 密钥，也会用职位信息进行网络搜索。',
    'Consulta los portales de empresa activos. Con una clave de Brave, también usa los datos de la oferta para buscar en la web.',
    '有効な企業の求人掲示板を確認します。Brave キーがある場合は求人情報をウェブ検索にも使用します。',
    'يفحص لوحات الشركات المفعّلة. عند توفر مفتاح Brave تُستخدم تفاصيل الوظيفة أيضًا للبحث على الويب.',
    'Vérifie les portails employeurs activés. Avec une clé Brave, les données du poste servent aussi à la recherche web.',
    'Prüft aktive Firmenportale. Mit Brave-Schlüssel werden die Stellendaten auch für die Websuche verwendet.'),
  'Check posting': row('核验职位', 'Verificar oferta', '求人を確認', 'تحقق من الإعلان', 'Vérifier l’offre', 'Anzeige prüfen'),
  'URL unreadable. Only pasted details can be checked.': row('无法读取链接，只能核验粘贴的职位信息。', 'URL inaccesible. Solo se comprueban los datos pegados.', 'URL を読み取れません。貼り付けた情報のみ確認できます。', 'تعذرت قراءة الرابط. يمكن التحقق من التفاصيل الملصقة فقط.', 'URL inaccessible. Seules les données collées peuvent être vérifiées.', 'URL nicht lesbar. Nur eingefügte Daten können geprüft werden.'),
  'Verified official posting': row('已核实官网职位', 'Oferta oficial verificada', '公式求人を確認済み', 'تم التحقق من الإعلان الرسمي', 'Offre officielle vérifiée', 'Offizielle Ausschreibung bestätigt'),
  'Possible match': row('可能匹配', 'Posible coincidencia', '一致の可能性あり', 'تطابق محتمل', 'Correspondance possible', 'Möglicher Treffer'),
  'Stale — deadline passed': row('已过申请截止日期', 'Plazo vencido', '応募期限切れ', 'انتهت مهلة التقديم', 'Date limite dépassée', 'Bewerbungsfrist abgelaufen'),
  'Unverified': row('未核实', 'Sin verificar', '未確認', 'غير مؤكد', 'Non vérifié', 'Nicht bestätigt'),
  'Requisition ID': row('招聘编号', 'ID de vacante', '求人番号', 'رقم الشاغر', 'Référence du poste', 'Stellen-ID'),
  'Matching fields': row('匹配项', 'Campos coincidentes', '一致した項目', 'الحقول المتطابقة', 'Champs concordants', 'Übereinstimmende Felder'),
  'Boards read': row('已读取的招聘平台数', 'Portales consultados', '確認した求人掲示板数', 'لوحات الوظائف المفحوصة', 'Portails consultés', 'Gelesene Portale'),
  'Web search off': row('未进行网络搜索', 'Sin búsqueda web', 'ウェブ検索なし', 'لم يتم البحث على الويب', 'Pas de recherche web', 'Keine Websuche'),
  'Web search complete': row('网络搜索完成', 'Búsqueda web completa', 'ウェブ検索完了', 'اكتمل البحث على الويب', 'Recherche web terminée', 'Websuche abgeschlossen'),
  'Web search incomplete': row('网络搜索未完成', 'Búsqueda web incompleta', 'ウェブ検索が未完了', 'البحث على الويب غير مكتمل', 'Recherche web incomplète', 'Websuche unvollständig'),
  'Location not listed': row('未注明地点', 'Ubicación no indicada', '勤務地の記載なし', 'الموقع غير مذكور', 'Lieu non précisé', 'Ort nicht angegeben'),
  'Pay not listed': row('未注明薪资', 'Sueldo no indicado', '給与の記載なし', 'الراتب غير مذكور', 'Salaire non précisé', 'Vergütung nicht angegeben'),
  'Posted': row('发布日期', 'Publicación', '掲載日', 'تاريخ النشر', 'Publication', 'Veröffentlicht'),
  'Deadline': row('截止日期', 'Fecha límite', '締切', 'الموعد النهائي', 'Date limite', 'Frist'),
  'Keyword monitoring': row('关键词监控', 'Seguimiento de palabras clave', 'キーワード監視', 'مراقبة الكلمات المفتاحية', 'Suivi par mots-clés', 'Stichwortüberwachung'),
  'Use commas for alternatives, e.g. cloud engineer, data analyst. Words in a group are searched together.': row(
    '用逗号分隔多组关键词，例如 cloud engineer, data analyst。组内关键词须同时命中，组间任选其一。',
    'Separa alternativas con comas, p. ej. cloud engineer, data analyst. Se buscan juntas las palabras de cada grupo.',
    '候補はカンマで区切ります（例：cloud engineer, data analyst）。グループ内の単語はすべて検索します。',
    'افصل البدائل بفاصلة مثل cloud engineer, data analyst. يُبحث عن كلمات المجموعة معًا.',
    'Séparez les options par une virgule, p. ex. cloud engineer, data analyst. Les mots d’un groupe sont recherchés ensemble.',
    'Alternativen mit Komma trennen, z. B. cloud engineer, data analyst. Die Wörter einer Gruppe werden zusammen gesucht.'),
  'Search complete.': row('搜索完成。', 'Búsqueda completada.', '検索完了。', 'اكتمل البحث.', 'Recherche terminée.', 'Suche abgeschlossen.'),
  'Search results will stay.': row('搜索结果将保留。', 'Se conservarán los resultados.', '検索結果は残ります。', 'ستبقى نتائج البحث.', 'Les résultats seront conservés.', 'Suchergebnisse bleiben erhalten.'),
  'Monitor results': row('监控结果', 'Resultados del seguimiento', '監視結果', 'نتائج المراقبة', 'Résultats du suivi', 'Überwachungsergebnisse'),
  'Run a saved search to find jobs.': row('运行已保存的搜索以查找职位。', 'Ejecuta una búsqueda guardada para encontrar ofertas.', '保存した検索を実行して求人を探してください。', 'شغّل بحثًا محفوظًا للعثور على وظائف.', 'Exécutez une recherche enregistrée pour trouver des offres.', 'Gespeicherte Suche starten, um Stellen zu finden.'),
  active: row('有效', 'Activa', '掲載中', 'نشط', 'Active', 'Aktiv'),
  expired: row('已过期', 'Vencida', '期限切れ', 'منتهي الصلاحية', 'Expirée', 'Abgelaufen'),
  unavailable: row('暂不可用', 'No disponible', '取得不可', 'غير متاح', 'Indisponible', 'Nicht verfügbar'),
  closed: row('已关闭', 'Cerrada', '募集終了', 'مغلق', 'Clôturée', 'Geschlossen')
}
