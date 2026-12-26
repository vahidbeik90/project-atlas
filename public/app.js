(() => {
  const root = document.getElementById("app");
  const config = window.__PORNIGO_CONFIG__ || {};
  let routeVersion = 0;
  let routeController = null;
  let suggestionTimer = null;
  let suggestionController = null;
  let pendingScrollRestoreY = null;
  let scrollSaveFrame = 0;
  let searchFocusGuardActive = false;
  let suppressSearchPopstate = false;
  let skipSearchGuardBlur = false;
  let searchViewportBaseline = null;
  let searchKeyboardWasOpen = false;
  try { history.scrollRestoration = "manual"; } catch {}
  addEventListener("scroll", () => {
    if (pendingScrollRestoreY != null || scrollSaveFrame) return;
    scrollSaveFrame = requestAnimationFrame(() => {
      scrollSaveFrame = 0;
      if (pendingScrollRestoreY != null) return;
      const state = history.state || {};
      if (state.pornigoRoute) history.replaceState({ ...state, scrollY: window.scrollY }, "", location.href);
    });
  }, { passive: true });

  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value == null || value === false) continue;
      if (key === "className") el.className = value;
      else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2).toLowerCase(), value);
      else el.setAttribute(key, value === true ? "" : String(value));
    }
    for (const child of kids.flat(Infinity)) {
      if (child == null || child === false) continue;
      el.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return el;
  }
  const LANGUAGES = Object.freeze(["en","de","es","fr","pt","it","ru","nl","pl","tr","ja","zh","ar","hi","ko"]);
  const TRANSLATIONS = {"en":{"gateEyebrow":"AGE-RESTRICTED CONTENT","gateTitle":"Are you 18 or older?","gateCopy":"This website contains age-restricted adult content. You must be at least 18 years old, or the age of majority where you live, and accessing this content must be legal in your location.","gateEnter":"I am 18 or older — Enter","gateExit":"I am under 18 — Exit","termsLink":"Terms","privacyLink":"Privacy","languageLabel":"Language","savedLink":"Saved","navVideos":"Videos","navNew":"New Videos","navTrending":"Trending","navMostClicked":"Most Clicked","navCategories":"Categories","navTags":"Tags","navPerformers":"Performers","navStudios":"Studios","navStores":"Stores","searchPlaceholder":"Search videos","searchButton":"Search","heroTitle":"Find scenes. Follow the source.","heroCopy":"Search releases, studios, performers and tags in one discovery space. Every watch link opens at its original source.","recentTitle":"Recently indexed","trendingTitle":"Trending this week","mostClickedTitle":"Most clicked from Pornigo","studioTitle":"Latest studio releases","moviesTitle":"Full-length movies","latest":"LATEST ADDITIONS","studios":"STUDIOS","performers":"PERFORMERS","savedTitle":"Saved videos","savedCopy":"Your saved videos are stored on this device. No account is needed.","noSaved":"You have not saved any videos yet.","browseVideos":"Browse videos","trendingCopy":"Ranked using Pornigo referrals from the last 7 days. Recent additions fill the list while activity builds.","mostClickedCopy":"Ranked by real clicks from Pornigo to original source pages.","noClicks":"There are no outbound clicks yet. As visitors open original source pages from Pornigo, the most-clicked list will appear here.","popularity":"Popularity"},"de":{"gateEyebrow":"INHALTE AB 18 JAHREN","gateTitle":"Bist du mindestens 18 Jahre alt?","gateCopy":"Diese Website enthält Inhalte für Erwachsene. Du musst mindestens 18 Jahre alt sein oder das in deinem Wohnort geltende Volljährigkeitsalter erreicht haben. Der Zugriff muss an deinem Standort legal sein.","gateEnter":"Ich bin mindestens 18 — Weiter","gateExit":"Ich bin unter 18 — Verlassen","termsLink":"Nutzungsbedingungen","privacyLink":"Datenschutz","languageLabel":"Sprache","savedLink":"Gespeichert","navVideos":"Videos","navNew":"Neue Videos","navTrending":"Trends","navMostClicked":"Meistgeklickt","navCategories":"Kategorien","navTags":"Tags","navPerformers":"Darsteller","navStudios":"Studios","navStores":"Shops","searchPlaceholder":"Videos suchen","searchButton":"Suchen","heroTitle":"Szenen finden. Zur Quelle.","heroCopy":"Finde Veröffentlichungen, Studios, Darsteller und Tags an einem Ort.","recentTitle":"Kürzlich indexiert","trendingTitle":"Diese Woche im Trend","mostClickedTitle":"Meistgeklickt auf Pornigo","studioTitle":"Neueste Studio-Veröffentlichungen","moviesTitle":"Spielfilme","latest":"NEUE EINTRÄGE","studios":"STUDIOS","performers":"DARSTELLER","savedTitle":"Gespeicherte Videos","savedCopy":"Deine gespeicherten Videos bleiben auf diesem Gerät. Kein Konto nötig.","noSaved":"Du hast noch keine Videos gespeichert.","browseVideos":"Videos durchsuchen","trendingCopy":"Sortiert nach Pornigo-Weiterleitungen der letzten 7 Tage.","mostClickedCopy":"Sortiert nach tatsächlichen Klicks von Pornigo zu den Originalquellen.","noClicks":"Noch keine ausgehenden Klicks.","popularity":"Beliebtheit"},"es":{"gateEyebrow":"CONTENIDO PARA MAYORES DE EDAD","gateTitle":"¿Tienes 18 años o más?","gateCopy":"Este sitio contiene contenido para adultos con restricción de edad. Debes tener al menos 18 años, o la mayoría de edad legal en tu lugar de residencia, y el acceso debe ser legal donde te encuentres.","gateEnter":"Tengo 18 años o más — Entrar","gateExit":"Soy menor de 18 — Salir","termsLink":"Términos","privacyLink":"Privacidad","languageLabel":"Idioma","savedLink":"Guardados","navVideos":"Vídeos","navNew":"Nuevos vídeos","navTrending":"Tendencias","navMostClicked":"Más clicados","navCategories":"Categorías","navTags":"Etiquetas","navPerformers":"Intérpretes","navStudios":"Estudios","navStores":"Tiendas","searchPlaceholder":"Buscar vídeos","searchButton":"Buscar","heroTitle":"Encuentra escenas. Sigue la fuente.","heroCopy":"Busca estrenos, estudios, intérpretes y etiquetas en un solo lugar.","recentTitle":"Añadidos recientemente","trendingTitle":"Tendencias de la semana","mostClickedTitle":"Más clicados en Pornigo","studioTitle":"Últimos estrenos de estudios","moviesTitle":"Películas completas","latest":"ÚLTIMAS INCORPORACIONES","studios":"ESTUDIOS","performers":"INTÉRPRETES","savedTitle":"Vídeos guardados","savedCopy":"Tus vídeos guardados se almacenan en este dispositivo. Sin cuenta.","noSaved":"Todavía no has guardado vídeos.","browseVideos":"Explorar vídeos","trendingCopy":"Clasificados por referencias de Pornigo durante los últimos 7 días.","mostClickedCopy":"Clasificados por clics reales desde Pornigo a las fuentes originales.","noClicks":"Todavía no hay clics salientes.","popularity":"Popularidad"},"fr":{"gateEyebrow":"CONTENU RÉSERVÉ AUX ADULTES","gateTitle":"Avez-vous 18 ans ou plus ?","gateCopy":"Ce site contient du contenu pour adultes soumis à une limite d’âge. Vous devez avoir au moins 18 ans, ou l’âge légal de la majorité dans votre lieu de résidence, et l’accès doit être légal dans votre région.","gateEnter":"J’ai 18 ans ou plus — Entrer","gateExit":"J’ai moins de 18 ans — Quitter","termsLink":"Conditions","privacyLink":"Confidentialité","languageLabel":"Langue","savedLink":"Enregistrés","navVideos":"Vidéos","navNew":"Nouvelles vidéos","navTrending":"Tendances","navMostClicked":"Les plus cliquées","navCategories":"Catégories","navTags":"Tags","navPerformers":"Interprètes","navStudios":"Studios","navStores":"Boutique","searchPlaceholder":"Rechercher des vidéos","searchButton":"Rechercher","heroTitle":"Trouvez des scènes. Suivez la source.","heroCopy":"Recherchez sorties, studios, interprètes et tags au même endroit.","recentTitle":"Ajoutées récemment","trendingTitle":"Tendances de la semaine","mostClickedTitle":"Les plus cliquées sur Pornigo","studioTitle":"Dernières sorties des studios","moviesTitle":"Films complets","latest":"DERNIERS AJOUTS","studios":"STUDIOS","performers":"INTERPRÈTES","savedTitle":"Vidéos enregistrées","savedCopy":"Vos vidéos sont enregistrées sur cet appareil. Aucun compte requis.","noSaved":"Vous n’avez pas encore enregistré de vidéos.","browseVideos":"Parcourir les vidéos","trendingCopy":"Classées selon les redirections Pornigo des 7 derniers jours.","mostClickedCopy":"Classées selon les clics réels de Pornigo vers les sources originales.","noClicks":"Aucun clic sortant pour le moment.","popularity":"Popularité"},"pt":{"gateEyebrow":"CONTEÚDO COM RESTRIÇÃO DE IDADE","gateTitle":"Você tem 18 anos ou mais?","gateCopy":"Este site contém conteúdo adulto com restrição de idade. Você deve ter pelo menos 18 anos, ou a maioridade legal onde reside, e o acesso deve ser permitido na sua localização.","gateEnter":"Tenho 18 anos ou mais — Entrar","gateExit":"Tenho menos de 18 anos — Sair","termsLink":"Termos","privacyLink":"Privacidade","languageLabel":"Idioma","savedLink":"Salvos","navVideos":"Vídeos","navNew":"Novos vídeos","navTrending":"Em alta","navMostClicked":"Mais clicados","navCategories":"Categorias","navTags":"Tags","navPerformers":"Artistas","navStudios":"Estúdios","navStores":"Lojas","searchPlaceholder":"Pesquisar vídeos","searchButton":"Pesquisar","heroTitle":"Encontre cenas. Siga a fonte.","heroCopy":"Pesquise lançamentos, estúdios, artistas e tags em um só lugar.","recentTitle":"Adicionados recentemente","trendingTitle":"Em alta nesta semana","mostClickedTitle":"Mais clicados no Pornigo","studioTitle":"Lançamentos recentes dos estúdios","moviesTitle":"Filmes completos","latest":"ADICIONADOS RECENTEMENTE","studios":"ESTÚDIOS","performers":"ARTISTAS","savedTitle":"Vídeos salvos","savedCopy":"Seus vídeos salvos ficam neste dispositivo. Não é necessário cadastro.","noSaved":"Você ainda não salvou vídeos.","browseVideos":"Explorar vídeos","trendingCopy":"Classificados por referências do Pornigo nos últimos 7 dias.","mostClickedCopy":"Classificados por cliques reais do Pornigo para as fontes originais.","noClicks":"Ainda não há cliques externos.","popularity":"Popularidade"},"it":{"gateEyebrow":"CONTENUTI PER ADULTI","gateTitle":"Hai almeno 18 anni?","gateCopy":"Questo sito contiene contenuti per adulti soggetti a limiti di età. Devi avere almeno 18 anni, o aver raggiunto la maggiore età prevista nel luogo in cui vivi, e l’accesso deve essere legale nella tua zona.","gateEnter":"Ho almeno 18 anni — Entra","gateExit":"Ho meno di 18 anni — Esci","termsLink":"Termini","privacyLink":"Privacy","languageLabel":"Lingua","savedLink":"Salvati","navVideos":"Video","navNew":"Nuovi video","navTrending":"Tendenze","navMostClicked":"Più cliccati","navCategories":"Categorie","navTags":"Tag","navPerformers":"Interpreti","navStudios":"Studi","navStores":"Negozio","searchPlaceholder":"Cerca video","searchButton":"Cerca","heroTitle":"Trova scene. Segui la fonte.","heroCopy":"Cerca uscite, studi, interpreti e tag in un unico spazio.","recentTitle":"Aggiunti di recente","trendingTitle":"Di tendenza questa settimana","mostClickedTitle":"Più cliccati su Pornigo","studioTitle":"Ultime uscite degli studi","moviesTitle":"Film completi","latest":"ULTIMI ARRIVI","studios":"STUDI","performers":"INTERPRETI","savedTitle":"Video salvati","savedCopy":"I video salvati restano su questo dispositivo. Nessun account necessario.","noSaved":"Non hai ancora salvato video.","browseVideos":"Sfoglia i video","trendingCopy":"Classificati in base ai referral di Pornigo degli ultimi 7 giorni.","mostClickedCopy":"Classificati in base ai clic reali da Pornigo alle fonti originali.","noClicks":"Non ci sono ancora clic in uscita.","popularity":"Popolarità"},"ru":{"gateEyebrow":"КОНТЕНТ 18+","gateTitle":"Вам исполнилось 18 лет?","gateCopy":"На сайте размещён контент для взрослых с возрастными ограничениями. Вам должно быть не менее 18 лет или достигнут установленный законом возраст совершеннолетия в вашей стране. Доступ должен быть разрешён в вашем регионе.","gateEnter":"Мне 18 лет или больше — Войти","gateExit":"Мне нет 18 лет — Выйти","termsLink":"Условия","privacyLink":"Конфиденциальность","languageLabel":"Язык","savedLink":"Сохранённое","navVideos":"Видео","navNew":"Новые видео","navTrending":"В тренде","navMostClicked":"Популярные","navCategories":"Категории","navTags":"Теги","navPerformers":"Модели","navStudios":"Студии","navStores":"Магазин","searchPlaceholder":"Поиск видео","searchButton":"Поиск","heroTitle":"Находите сцены. Переходите к источнику.","heroCopy":"Ищите новинки, студии, исполнителей и теги в одном каталоге.","recentTitle":"Недавно добавлено","trendingTitle":"В тренде за неделю","mostClickedTitle":"Чаще переходят с Pornigo","studioTitle":"Новые релизы студий","moviesTitle":"Полнометражные фильмы","latest":"НОВЫЕ ДОБАВЛЕНИЯ","studios":"СТУДИИ","performers":"ИСПОЛНИТЕЛИ","savedTitle":"Сохранённые видео","savedCopy":"Сохранённые видео хранятся на этом устройстве. Аккаунт не нужен.","noSaved":"Вы пока ничего не сохранили.","browseVideos":"Смотреть каталог","trendingCopy":"Рейтинг по переходам с Pornigo за последние 7 дней.","mostClickedCopy":"Рейтинг по реальным переходам с Pornigo на исходные сайты.","noClicks":"Пока нет исходящих переходов.","popularity":"Популярность"},"nl":{"gateEyebrow":"LEEFTIJDSGEBONDEN INHOUD","gateTitle":"Ben je 18 jaar of ouder?","gateCopy":"Deze website bevat leeftijdsgebonden inhoud voor volwassenen. Je moet minimaal 18 jaar zijn, of de wettelijke meerderjarigheidsleeftijd in je woonplaats hebben bereikt. Toegang moet lokaal toegestaan zijn.","gateEnter":"Ik ben 18 jaar of ouder — Enter","gateExit":"Ik ben jonger dan 18 — Afsluiten","termsLink":"Voorwaarden","privacyLink":"Privacy","languageLabel":"Taal","savedLink":"Opgeslagen","navVideos":"Video's","navNew":"Nieuwe video's","navTrending":"Trending","navMostClicked":"Meest geklikt","navCategories":"Categorieën","navTags":"Tags","navPerformers":"Modellen","navStudios":"Studio's","navStores":"Winkel","searchPlaceholder":"Video's zoeken","searchButton":"Zoeken","heroTitle":"Vind scènes. Volg de bron.","heroCopy":"Zoek releases, studio's, performers en tags op één plek.","recentTitle":"Recent toegevoegd","trendingTitle":"Trending deze week","mostClickedTitle":"Meest geklikt via Pornigo","studioTitle":"Nieuwste studioreleases","moviesTitle":"Speelfilms","latest":"NIEUW TOEGEVOEGD","studios":"STUDIO'S","performers":"PERFORMERS","savedTitle":"Opgeslagen video's","savedCopy":"Je opgeslagen video's blijven op dit apparaat. Geen account nodig.","noSaved":"Je hebt nog geen video's opgeslagen.","browseVideos":"Video's bekijken","trendingCopy":"Gerangschikt op Pornigo-doorverwijzingen van de afgelopen 7 dagen.","mostClickedCopy":"Gerangschikt op echte klikken van Pornigo naar originele bronnen.","noClicks":"Er zijn nog geen uitgaande klikken.","popularity":"Populariteit"},"pl":{"gateEyebrow":"TREŚCI DLA DOROSŁYCH","gateTitle":"Czy masz ukończone 18 lat?","gateCopy":"Ta strona zawiera treści dla dorosłych z ograniczeniem wiekowym. Musisz mieć co najmniej 18 lat lub osiągnąć wiek pełnoletności obowiązujący w miejscu zamieszkania. Dostęp musi być tam legalny.","gateEnter":"Mam 18 lat lub więcej — Wejdź","gateExit":"Mam mniej niż 18 lat — Wyjdź","termsLink":"Warunki","privacyLink":"Prywatność","languageLabel":"Język","savedLink":"Zapisane","navVideos":"Wideo","navNew":"Nowe filmy","navTrending":"Na czasie","navMostClicked":"Najczęściej klikane","navCategories":"Kategorie","navTags":"Tagi","navPerformers":"Wykonawcy","navStudios":"Studia","navStores":"Sklep","searchPlaceholder":"Szukaj filmów","searchButton":"Szukaj","heroTitle":"Znajdź sceny. Przejdź do źródła.","heroCopy":"Wyszukuj premiery, studia, wykonawców i tagi w jednym miejscu.","recentTitle":"Ostatnio dodane","trendingTitle":"Popularne w tym tygodniu","mostClickedTitle":"Najczęściej wybierane z Pornigo","studioTitle":"Najnowsze premiery studiów","moviesTitle":"Filmy pełnometrażowe","latest":"OSTATNIO DODANE","studios":"STUDIA","performers":"WYKONAWCY","savedTitle":"Zapisane filmy","savedCopy":"Zapisane filmy są przechowywane na tym urządzeniu. Konto nie jest potrzebne.","noSaved":"Nie zapisano jeszcze żadnych filmów.","browseVideos":"Przeglądaj filmy","trendingCopy":"Ranking według przejść z Pornigo z ostatnich 7 dni.","mostClickedCopy":"Ranking według rzeczywistych kliknięć z Pornigo do źródeł.","noClicks":"Brak kliknięć wychodzących.","popularity":"Popularność"},"tr":{"gateEyebrow":"YAŞ SINIRLI İÇERİK","gateTitle":"18 yaşında veya daha büyük müsünüz?","gateCopy":"Bu site yaş kısıtlamalı yetişkin içerikleri barındırır. En az 18 yaşında veya yaşadığınız yerdeki yasal reşitlik yaşında olmalısınız. İçeriğe erişim bulunduğunuz yerde yasal olmalıdır.","gateEnter":"18 yaşındayım veya daha büyüğüm — Gir","gateExit":"18 yaşından küçüğüm — Çık","termsLink":"Koşullar","privacyLink":"Gizlilik","languageLabel":"Dil","savedLink":"Kaydedilenler","navVideos":"Videolar","navNew":"Yeni videolar","navTrending":"Trendler","navMostClicked":"En çok tıklanan","navCategories":"Kategoriler","navTags":"Etiketler","navPerformers":"Oyuncular","navStudios":"Stüdyolar","navStores":"Mağaza","searchPlaceholder":"Video ara","searchButton":"Ara","heroTitle":"Sahneleri bul. Kaynağı takip et.","heroCopy":"Yeni yayınları, stüdyoları, oyuncuları ve etiketleri tek yerde ara.","recentTitle":"Yeni eklenenler","trendingTitle":"Bu haftanın trendleri","mostClickedTitle":"Pornigo'dan en çok tıklananlar","studioTitle":"En yeni stüdyo yayınları","moviesTitle":"Uzun metrajlı filmler","latest":"SON EKLENENLER","studios":"STÜDYOLAR","performers":"OYUNCULAR","savedTitle":"Kaydedilen videolar","savedCopy":"Kaydedilen videolar bu cihazda saklanır. Hesap gerekmez.","noSaved":"Henüz video kaydetmediniz.","browseVideos":"Videolara göz at","trendingCopy":"Son 7 gündeki Pornigo yönlendirmelerine göre sıralanır.","mostClickedCopy":"Pornigo'dan orijinal kaynaklara yapılan gerçek tıklamalara göre sıralanır.","noClicks":"Henüz giden tıklama yok.","popularity":"Popülerlik"},"ja":{"gateEyebrow":"年齢制限コンテンツ","gateTitle":"18歳以上ですか？","gateCopy":"このサイトには年齢制限のある成人向けコンテンツが含まれます。18歳以上、またはお住まいの地域の法定成人年齢に達しており、地域の法律でアクセスが認められている必要があります。","gateEnter":"18歳以上です — 入る","gateExit":"18歳未満です — 出る","termsLink":"利用規約","privacyLink":"プライバシー","languageLabel":"言語","savedLink":"保存済み","navVideos":"動画","navNew":"新着動画","navTrending":"トレンド","navMostClicked":"人気順","navCategories":"カテゴリー","navTags":"タグ","navPerformers":"出演者","navStudios":"スタジオ","navStores":"ストア","searchPlaceholder":"動画を検索","searchButton":"検索","heroTitle":"シーンを探して、元のサイトへ。","heroCopy":"新作、スタジオ、出演者、タグをまとめて検索できます。","recentTitle":"最近追加","trendingTitle":"今週のトレンド","mostClickedTitle":"Pornigoからのクリック数順","studioTitle":"スタジオの最新リリース","moviesTitle":"長編作品","latest":"新着","studios":"スタジオ","performers":"出演者","savedTitle":"保存した動画","savedCopy":"保存した動画はこの端末に保存されます。アカウントは不要です。","noSaved":"まだ動画を保存していません。","browseVideos":"動画を見る","trendingCopy":"過去7日間のPornigoからの遷移数に基づくランキングです。","mostClickedCopy":"Pornigoから元のサイトへの実際のクリック数順です。","noClicks":"まだ外部へのクリックはありません。","popularity":"人気度"},"zh":{"gateEyebrow":"成人限制内容","gateTitle":"您是否已满 18 周岁？","gateCopy":"本网站包含有年龄限制的成人内容。您必须年满 18 周岁或达到居住地的法定成年年龄，并且当地法律允许访问此类内容。","gateEnter":"我已满 18 周岁 — 进入","gateExit":"我未满 18 周岁 — 离开","termsLink":"服务条款","privacyLink":"隐私","languageLabel":"语言","savedLink":"已收藏","navVideos":"视频","navNew":"最新视频","navTrending":"热门趋势","navMostClicked":"点击最多","navCategories":"分类","navTags":"标签","navPerformers":"演员","navStudios":"片商","navStores":"商店","searchPlaceholder":"搜索视频","searchButton":"搜索","heroTitle":"发现视频，前往原始来源。","heroCopy":"在同一目录中搜索新片、片商、演员和标签。","recentTitle":"最近收录","trendingTitle":"本周热门","mostClickedTitle":"Pornigo 点击最多","studioTitle":"片商最新发布","moviesTitle":"长篇影片","latest":"最新收录","studios":"片商","performers":"演员","savedTitle":"已收藏视频","savedCopy":"收藏的视频保存在此设备上，无需账户。","noSaved":"您尚未收藏任何视频。","browseVideos":"浏览视频","trendingCopy":"按最近 7 天来自 Pornigo 的跳转次数排序。","mostClickedCopy":"按从 Pornigo 跳转到原始来源的真实点击次数排序。","noClicks":"目前还没有外部点击。","popularity":"热度"},"ar":{"gateEyebrow":"محتوى مقيّد بالعمر","gateTitle":"هل عمرك 18 عاماً أو أكثر؟","gateCopy":"يحتوي هذا الموقع على محتوى للبالغين مقيّد بالعمر. يجب أن يكون عمرك 18 عاماً على الأقل أو بلغت سن الرشد القانوني في مكان إقامتك، وأن يكون الوصول إلى هذا المحتوى قانونياً في منطقتك.","gateEnter":"عمري 18 عاماً أو أكثر — دخول","gateExit":"عمري أقل من 18 عاماً — خروج","termsLink":"الشروط","privacyLink":"الخصوصية","languageLabel":"اللغة","savedLink":"المحفوظات","navVideos":"الفيديوهات","navNew":"أحدث الفيديوهات","navTrending":"الرائج","navMostClicked":"الأكثر نقراً","navCategories":"التصنيفات","navTags":"الوسوم","navPerformers":"المؤدون","navStudios":"الاستوديوهات","navStores":"المتجر","searchPlaceholder":"ابحث عن فيديوهات","searchButton":"بحث","heroTitle":"اكتشف المشاهد وانتقل إلى المصدر.","heroCopy":"ابحث عن الإصدارات والاستوديوهات والمؤدين والوسوم في مكان واحد.","recentTitle":"أضيفت مؤخراً","trendingTitle":"الأكثر رواجاً هذا الأسبوع","mostClickedTitle":"الأكثر نقراً من Pornigo","studioTitle":"أحدث إصدارات الاستوديوهات","moviesTitle":"أفلام كاملة","latest":"أحدث الإضافات","studios":"الاستوديوهات","performers":"المؤدون","savedTitle":"الفيديوهات المحفوظة","savedCopy":"تُحفظ فيديوهاتك على هذا الجهاز دون الحاجة إلى حساب.","noSaved":"لم تحفظ أي فيديو بعد.","browseVideos":"تصفح الفيديوهات","trendingCopy":"الترتيب حسب الإحالات من Pornigo خلال آخر 7 أيام.","mostClickedCopy":"الترتيب حسب النقرات الفعلية من Pornigo إلى المصادر الأصلية.","noClicks":"لا توجد نقرات صادرة حتى الآن.","popularity":"الشعبية"}};
  TRANSLATIONS.hi = {"gateEyebrow":"केवल वयस्कों के लिए","gateTitle":"क्या आपकी उम्र 18 वर्ष या उससे अधिक है?","gateCopy":"इस वेबसाइट पर आयु-प्रतिबंधित वयस्क सामग्री है। आपकी उम्र कम से कम 18 वर्ष या आपके निवास स्थान की कानूनी वयस्कता की आयु होनी चाहिए और आपके क्षेत्र में ऐसी सामग्री देखना कानूनी होना चाहिए।","gateEnter":"मैं 18 वर्ष या अधिक का हूँ — प्रवेश करें","gateExit":"मैं 18 वर्ष से कम हूँ — बाहर जाएँ","termsLink":"नियम","privacyLink":"गोपनीयता","languageLabel":"भाषा","savedLink":"सहेजे गए","navVideos":"वीडियो","navNew":"नए वीडियो","navTrending":"ट्रेंडिंग","navMostClicked":"सबसे अधिक क्लिक","navCategories":"श्रेणियाँ","navTags":"टैग","navPerformers":"कलाकार","navStudios":"स्टूडियो","navStores":"स्टोर","searchPlaceholder":"वीडियो खोजें","searchButton":"खोजें","heroTitle":"सीन खोजें। मूल स्रोत तक जाएँ।","heroCopy":"रिलीज़, स्टूडियो, कलाकार और टैग एक ही जगह खोजें।","recentTitle":"हाल में जोड़े गए","trendingTitle":"इस सप्ताह ट्रेंडिंग","mostClickedTitle":"Pornigo से सबसे अधिक क्लिक","studioTitle":"स्टूडियो की नवीनतम रिलीज़","moviesTitle":"फीचर फ़िल्में","latest":"नवीनतम जोड़","studios":"स्टूडियो","performers":"कलाकार","savedTitle":"सहेजे गए वीडियो","savedCopy":"आपके सहेजे गए वीडियो इसी डिवाइस पर रखे जाते हैं। खाते की आवश्यकता नहीं है।","noSaved":"आपने अभी तक कोई वीडियो सहेजा नहीं है।","browseVideos":"वीडियो देखें","trendingCopy":"पिछले 7 दिनों में Pornigo से हुए वास्तविक रेफ़रल के आधार पर क्रमित।","mostClickedCopy":"Pornigo से मूल स्रोत वेबसाइटों तक हुए वास्तविक क्लिक के आधार पर क्रमित।","noClicks":"अभी तक कोई बाहरी क्लिक दर्ज नहीं हुआ है।","popularity":"लोकप्रियता"};
  TRANSLATIONS.ko = {"gateEyebrow":"성인 전용 콘텐츠","gateTitle":"만 18세 이상인가요?","gateCopy":"이 웹사이트에는 연령 제한이 있는 성인 콘텐츠가 포함되어 있습니다. 만 18세 이상이거나 거주 지역의 법적 성년 연령에 도달해야 하며, 해당 지역에서 콘텐츠 이용이 합법이어야 합니다.","gateEnter":"만 18세 이상입니다 — 입장","gateExit":"만 18세 미만입니다 — 나가기","termsLink":"이용약관","privacyLink":"개인정보 보호","languageLabel":"언어","savedLink":"저장됨","navVideos":"동영상","navNew":"최신 동영상","navTrending":"인기 급상승","navMostClicked":"최다 클릭","navCategories":"카테고리","navTags":"태그","navPerformers":"출연자","navStudios":"스튜디오","navStores":"스토어","searchPlaceholder":"동영상 검색","searchButton":"검색","heroTitle":"장면을 찾고 원본 출처로 이동하세요.","heroCopy":"신작, 스튜디오, 출연자와 태그를 한 곳에서 검색하세요.","recentTitle":"최근 추가","trendingTitle":"이번 주 인기 영상","mostClickedTitle":"Pornigo에서 가장 많이 클릭","studioTitle":"스튜디오 최신 공개작","moviesTitle":"장편 작품","latest":"최신 추가","studios":"스튜디오","performers":"출연자","savedTitle":"저장한 동영상","savedCopy":"저장한 동영상은 이 기기에 보관됩니다. 계정이 필요하지 않습니다.","noSaved":"아직 저장한 동영상이 없습니다.","browseVideos":"동영상 둘러보기","trendingCopy":"최근 7일간 Pornigo에서 발생한 실제 외부 이동을 기준으로 정렬합니다.","mostClickedCopy":"Pornigo에서 원본 사이트로 이동한 실제 클릭 수를 기준으로 정렬합니다.","noClicks":"아직 외부 클릭이 기록되지 않았습니다.","popularity":"인기도"};
  let currentLanguage = "en";
  let languageWasChosen = false;
  try {
    const savedLanguage = localStorage.getItem("pornigo-language");
    if (LANGUAGES.includes(savedLanguage)) { currentLanguage = savedLanguage; languageWasChosen = true; }
  } catch {}
  const tr = key => TRANSLATIONS[currentLanguage]?.[key] || TRANSLATIONS.en[key] || key;
  const EXTRA_TRANSLATIONS = {
    en: { retry:"Retry", trendingFallback:"Trending is being prepared. Here are the latest additions instead.", interests:"Based on your interests" },
    de: { retry:"Erneut versuchen", trendingFallback:"Trends werden vorbereitet. Hier sind stattdessen die neuesten Einträge.", interests:"Basierend auf deinen Interessen" },
    es: { retry:"Reintentar", trendingFallback:"Estamos preparando tendencias. Mientras tanto, aquí tienes las últimas novedades.", interests:"Según tus intereses" },
    fr: { retry:"Réessayer", trendingFallback:"Les tendances sont en préparation. Voici les dernières nouveautés.", interests:"Selon vos intérêts" },
    pt: { retry:"Tentar novamente", trendingFallback:"As tendências estão sendo preparadas. Veja as novidades recentes.", interests:"Com base nos seus interesses" },
    it: { retry:"Riprova", trendingFallback:"Le tendenze sono in preparazione. Ecco le ultime novità.", interests:"In base ai tuoi interessi" },
    ru: { retry:"Повторить", trendingFallback:"Подборка трендов готовится. Пока доступны последние добавления.", interests:"С учётом ваших интересов" },
    nl: { retry:"Opnieuw proberen", trendingFallback:"De trendinglijst wordt voorbereid. Bekijk intussen de nieuwste toevoegingen.", interests:"Op basis van je interesses" },
    pl: { retry:"Spróbuj ponownie", trendingFallback:"Przygotowujemy trendy. Zobacz najnowsze materiały.", interests:"Na podstawie Twoich zainteresowań" },
    tr: { retry:"Yeniden dene", trendingFallback:"Trend listesi hazırlanıyor. Şimdilik son eklenenlere göz atın.", interests:"İlgi alanlarınıza göre" },
    ja: { retry:"再試行", trendingFallback:"トレンドを準備中です。最新の追加動画をご覧ください。", interests:"興味に基づくおすすめ" },
    zh: { retry:"重试", trendingFallback:"热门内容正在准备中。先看看最新添加的视频。", interests:"根据您的兴趣推荐" },
    ar: { retry:"إعادة المحاولة", trendingFallback:"يجري إعداد قائمة الرائج. إليك أحدث الإضافات الآن.", interests:"حسب اهتماماتك" },
    hi: { retry:"फिर कोशिश करें", trendingFallback:"ट्रेंडिंग सूची तैयार हो रही है। अभी नवीनतम वीडियो देखें।", interests:"आपकी रुचि के अनुसार" },
    ko: { retry:"다시 시도", trendingFallback:"인기 목록을 준비 중입니다. 최신 추가 항목을 확인하세요.", interests:"관심사 기반 추천" }
  };
  const trExtra = key => EXTRA_TRANSLATIONS[currentLanguage]?.[key] || EXTRA_TRANSLATIONS.en[key] || key;
  const TAG_EXPAND_LABELS = {
    en:["View more","View less"],de:["Mehr anzeigen","Weniger anzeigen"],es:["Ver más","Ver menos"],
    fr:["Voir plus","Voir moins"],pt:["Ver mais","Ver menos"],it:["Mostra altro","Mostra meno"],
    ru:["Показать ещё","Скрыть"],nl:["Meer weergeven","Minder weergeven"],pl:["Pokaż więcej","Pokaż mniej"],
    tr:["Daha fazla","Daha az"],ja:["もっと見る","閉じる"],zh:["查看更多","收起"],
    ar:["عرض المزيد","عرض أقل"],hi:["और देखें","कम देखें"],ko:["더 보기","접기"]
  };
  const TRANSLATION_STATUS_LABELS = Object.freeze({
    en:"Some video titles could not be translated. Please reload the page.",
    de:"Einige Videotitel konnten nicht übersetzt werden. Bitte lade die Seite neu.",
    es:"No se pudieron traducir algunos títulos de vídeo. Vuelve a cargar la página.",
    fr:"Certains titres vidéo n’ont pas pu être traduits. Rechargez la page.",
    pt:"Alguns títulos de vídeo não puderam ser traduzidos. Recarregue a página.",
    it:"Alcuni titoli dei video non sono stati tradotti. Ricarica la pagina.",
    ru:"Некоторые названия видео не удалось перевести. Перезагрузите страницу.",
    nl:"Sommige videotitels konden niet worden vertaald. Laad de pagina opnieuw.",
    pl:"Nie udało się przetłumaczyć niektórych tytułów filmów. Odśwież stronę.",
    tr:"Bazı video başlıkları çevrilemedi. Lütfen sayfayı yenileyin.",
    ja:"一部の動画タイトルを翻訳できませんでした。ページを再読み込みしてください。",
    zh:"部分视频标题无法翻译。请重新加载页面。",
    ar:"تعذرت ترجمة بعض عناوين الفيديو. يرجى إعادة تحميل الصفحة.",
    hi:"कुछ वीडियो शीर्षकों का अनुवाद नहीं हो सका। कृपया पेज फिर से लोड करें।",
    ko:"일부 동영상 제목을 번역하지 못했습니다. 페이지를 새로고침해 주세요."
  });
  const RUNTIME_LABELS = Object.freeze({"en":{"matchingVideosLoaded":"{count} matching videos loaded","viewAll":"View all","availableToWatchOn":"Available to watch on:","visitOriginalSource":"Visit original source ↗","similarVideos":"Similar videos","moreFrom":"More from {name}","moreIn":"More in {name}","viewMore":"View more","studio":"Studio:","performers":"Performers","tags":"Tags","partnerStores":"Partner stores","metadataAttribution":"Metadata provided by Perverzija DB. The video is not hosted by Pornigo."},"de":{"matchingVideosLoaded":"{count} passende Videos geladen","viewAll":"Alle anzeigen","availableToWatchOn":"Verfügbar bei:","visitOriginalSource":"Originalquelle besuchen ↗","similarVideos":"Ähnliche Videos","moreFrom":"Mehr von {name}","moreIn":"Mehr in {name}","viewMore":"Mehr anzeigen","studio":"Studio:","performers":"Darsteller","tags":"Tags","partnerStores":"Partner-Shops","metadataAttribution":"Metadaten von Perverzija DB. Das Video wird nicht von Pornigo gehostet."},"es":{"matchingVideosLoaded":"{count} vídeos coincidentes cargados","viewAll":"Ver todo","availableToWatchOn":"Disponible en:","visitOriginalSource":"Visitar la fuente original ↗","similarVideos":"Vídeos similares","moreFrom":"Más de {name}","moreIn":"Más en {name}","viewMore":"Ver más","studio":"Estudio:","performers":"Intérpretes","tags":"Etiquetas","partnerStores":"Tiendas asociadas","metadataAttribution":"Metadatos proporcionados por Perverzija DB. Pornigo no aloja el vídeo."},"fr":{"matchingVideosLoaded":"{count} vidéos correspondantes chargées","viewAll":"Tout voir","availableToWatchOn":"Disponible sur :","visitOriginalSource":"Visiter la source originale ↗","similarVideos":"Vidéos similaires","moreFrom":"Plus de {name}","moreIn":"Plus dans {name}","viewMore":"Voir plus","studio":"Studio :","performers":"Interprètes","tags":"Tags","partnerStores":"Boutiques partenaires","metadataAttribution":"Métadonnées fournies par Perverzija DB. La vidéo n’est pas hébergée par Pornigo."},"pt":{"matchingVideosLoaded":"{count} vídeos correspondentes carregados","viewAll":"Ver tudo","availableToWatchOn":"Disponível em:","visitOriginalSource":"Visitar a fonte original ↗","similarVideos":"Vídeos semelhantes","moreFrom":"Mais de {name}","moreIn":"Mais em {name}","viewMore":"Ver mais","studio":"Estúdio:","performers":"Artistas","tags":"Tags","partnerStores":"Lojas parceiras","metadataAttribution":"Metadados fornecidos pelo Perverzija DB. O vídeo não é hospedado pelo Pornigo."},"it":{"matchingVideosLoaded":"Caricati {count} video corrispondenti","viewAll":"Vedi tutti","availableToWatchOn":"Disponibile su:","visitOriginalSource":"Visita la fonte originale ↗","similarVideos":"Video simili","moreFrom":"Altro da {name}","moreIn":"Altro in {name}","viewMore":"Mostra altro","studio":"Studio:","performers":"Interpreti","tags":"Tag","partnerStores":"Negozi partner","metadataAttribution":"Metadati forniti da Perverzija DB. Il video non è ospitato da Pornigo."},"ru":{"matchingVideosLoaded":"Загружено видео: {count}","viewAll":"Показать все","availableToWatchOn":"Доступно для просмотра на:","visitOriginalSource":"Перейти к оригиналу ↗","similarVideos":"Похожие видео","moreFrom":"Ещё от {name}","moreIn":"Ещё в разделе {name}","viewMore":"Показать ещё","studio":"Студия:","performers":"Исполнители","tags":"Теги","partnerStores":"Магазины партнёров","metadataAttribution":"Метаданные предоставлены Perverzija DB. Видео не размещено на Pornigo."},"nl":{"matchingVideosLoaded":"{count} overeenkomende video's geladen","viewAll":"Alles bekijken","availableToWatchOn":"Te bekijken op:","visitOriginalSource":"Bekijk de originele bron ↗","similarVideos":"Vergelijkbare video's","moreFrom":"Meer van {name}","moreIn":"Meer in {name}","viewMore":"Meer bekijken","studio":"Studio:","performers":"Uitvoerders","tags":"Tags","partnerStores":"Partnerwinkels","metadataAttribution":"Metadata verstrekt door Perverzija DB. De video wordt niet gehost door Pornigo."},"pl":{"matchingVideosLoaded":"Wczytano pasujące filmy: {count}","viewAll":"Zobacz wszystkie","availableToWatchOn":"Dostępne do obejrzenia w:","visitOriginalSource":"Przejdź do oryginalnego źródła ↗","similarVideos":"Podobne filmy","moreFrom":"Więcej od {name}","moreIn":"Więcej w {name}","viewMore":"Zobacz więcej","studio":"Studio:","performers":"Wykonawcy","tags":"Tagi","partnerStores":"Sklepy partnerskie","metadataAttribution":"Metadane udostępnia Perverzija DB. Film nie jest hostowany przez Pornigo."},"tr":{"matchingVideosLoaded":"{count} eşleşen video yüklendi","viewAll":"Tümünü gör","availableToWatchOn":"İzlenebileceği yer:","visitOriginalSource":"Orijinal kaynağı ziyaret et ↗","similarVideos":"Benzer videolar","moreFrom":"{name} tarafından daha fazlası","moreIn":"{name} içinde daha fazlası","viewMore":"Daha fazlasını gör","studio":"Stüdyo:","performers":"Oyuncular","tags":"Etiketler","partnerStores":"İş ortağı mağazaları","metadataAttribution":"Veriler Perverzija DB tarafından sağlanır. Video Pornigo'da barındırılmaz."},"ja":{"matchingVideosLoaded":"一致する動画を{count}件読み込みました","viewAll":"すべて表示","availableToWatchOn":"視聴先:","visitOriginalSource":"元のサイトを開く ↗","similarVideos":"類似動画","moreFrom":"{name}のその他","moreIn":"{name}のその他","viewMore":"もっと見る","studio":"スタジオ:","performers":"出演者","tags":"タグ","partnerStores":"提携ストア","metadataAttribution":"メタデータ提供元: Perverzija DB。動画はPornigoでホストされていません。"},"zh":{"matchingVideosLoaded":"已加载 {count} 个匹配视频","viewAll":"查看全部","availableToWatchOn":"可在以下平台观看：","visitOriginalSource":"访问原始来源 ↗","similarVideos":"相似视频","moreFrom":"更多来自{name}","moreIn":"{name}中的更多内容","viewMore":"查看更多","studio":"制作商：","performers":"出演者","tags":"标签","partnerStores":"合作商店","metadataAttribution":"元数据由 Perverzija DB 提供。视频并未托管在 Pornigo。"},"ar":{"matchingVideosLoaded":"تم تحميل {count} فيديو مطابق","viewAll":"عرض الكل","availableToWatchOn":"متاح للمشاهدة على:","visitOriginalSource":"زيارة المصدر الأصلي ↗","similarVideos":"فيديوهات مشابهة","moreFrom":"المزيد من {name}","moreIn":"المزيد في {name}","viewMore":"عرض المزيد","studio":"الاستوديو:","performers":"المؤدون","tags":"الوسوم","partnerStores":"المتاجر الشريكة","metadataAttribution":"البيانات الوصفية مقدمة من Perverzija DB. الفيديو غير مستضاف على Pornigo."},"hi":{"matchingVideosLoaded":"{count} मेल खाते वीडियो लोड हुए","viewAll":"सभी देखें","availableToWatchOn":"यहाँ देखने के लिए उपलब्ध:","visitOriginalSource":"मूल स्रोत पर जाएँ ↗","similarVideos":"मिलते-जुलते वीडियो","moreFrom":"{name} से और","moreIn":"{name} में और","viewMore":"और देखें","studio":"स्टूडियो:","performers":"कलाकार","tags":"टैग","partnerStores":"साझेदार स्टोर","metadataAttribution":"मेटाडेटा Perverzija DB द्वारा दिया गया है। वीडियो Pornigo पर होस्ट नहीं है।"},"ko":{"matchingVideosLoaded":"일치하는 동영상 {count}개를 불러왔습니다","viewAll":"모두 보기","availableToWatchOn":"시청 가능 플랫폼:","visitOriginalSource":"원본 사이트 방문 ↗","similarVideos":"비슷한 동영상","moreFrom":"{name}의 다른 콘텐츠","moreIn":"{name}의 다른 콘텐츠","viewMore":"더 보기","studio":"스튜디오:","performers":"출연자","tags":"태그","partnerStores":"제휴 스토어","metadataAttribution":"메타데이터 제공: Perverzija DB. 동영상은 Pornigo에서 호스팅되지 않습니다."}});
  const runtimeLabel = key => RUNTIME_LABELS[currentLanguage]?.[key] || RUNTIME_LABELS.en[key] || key;
  const tagExpandLabel = expanded => (TAG_EXPAND_LABELS[currentLanguage] || TAG_EXPAND_LABELS.en)[expanded ? 1 : 0];
  async function detectVisitorLanguage() {
    if (languageWasChosen) return;
    try {
      const response = await fetch("/api/locale", { headers: { accept: "application/json" }, cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      const detected = LANGUAGES.includes(data.language) ? data.language : "en";
      if (languageWasChosen || currentLanguage === detected) return;
      currentLanguage = detected;
      const selector = document.getElementById("language-select");
      if (selector) selector.value = currentLanguage;
      applyShellLanguage();
      if (localStorage.getItem("pornigo-age") === "1") route();
    } catch {}
  }
  function applyShellLanguage() {
    const dictionary = TRANSLATIONS[currentLanguage] || TRANSLATIONS.en;
    document.documentElement.lang = currentLanguage;
    document.documentElement.dir = currentLanguage === "ar" ? "rtl" : "ltr";
    document.querySelectorAll("[data-i18n]").forEach(node => { const key = node.getAttribute("data-i18n"); if (dictionary[key]) node.textContent = dictionary[key]; });
    document.querySelectorAll("[data-i18n-placeholder]").forEach(node => { const key = node.getAttribute("data-i18n-placeholder"); if (dictionary[key]) node.setAttribute("placeholder", dictionary[key]); });
  }
  const SAVED_KEY = "pornigo-saved-videos-v1";
  function readSavedVideos() {
    try { const parsed = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]"); return Array.isArray(parsed) ? parsed.filter(item => item && /^\d{1,12}$/.test(String(item.id || "").replace(/^pvdb-/, ""))).slice(-300) : []; } catch { return []; }
  }
  function updateSavedCount() { const counter = document.getElementById("saved-count"); if (counter) counter.textContent = String(readSavedVideos().length); }
  function toggleSavedVideo(item) {
    const id = String(item?.id || "").replace(/^pvdb-/, ""); if (!/^\d{1,12}$/.test(id)) return false;
    const saved = readSavedVideos(); const existing = saved.findIndex(video => String(video.id).replace(/^pvdb-/, "") === id);
    if (existing >= 0) saved.splice(existing, 1); else saved.push({ id, title:String(item.title || "Untitled video").slice(0,500), description:String(item.description || "").slice(0,1200), thumbnail:item.thumbnail || null, duration:item.duration || "", duration_seconds:item.duration_seconds ?? null, source_site:item.source_site || "", views:Number.isSafeInteger(Number(item.views)) && item.views != null ? Number(item.views) : null, outbound_clicks:Number(item.outbound_clicks || 0), studio:item.studio || null, network:item.network || null, performers:Array.isArray(item.performers) ? item.performers : [], tags:Array.isArray(item.tags) ? item.tags : [], tag_slugs:Array.isArray(item.tag_slugs) ? item.tag_slugs : [], last_updated:item.last_updated || "", published_at:item.published_at || "" });
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(saved.slice(-300))); } catch {}
    updateSavedCount(); return true;
  }
  function saveVideoButton(item, className = "card-save") {
    const saved = readSavedVideos().some(video => String(video.id).replace(/^pvdb-/, "") === String(item.id || "").replace(/^pvdb-/, ""));
    const button = h("button", { type:"button", class:className, "aria-label":saved ? "Remove from saved videos" : "Save video", "aria-pressed":String(saved), title:saved ? "Remove from saved videos" : "Save video" }, saved ? "♥" : "♡");
    button.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); if (!toggleSavedVideo(item)) return; const next = button.getAttribute("aria-pressed") !== "true"; button.setAttribute("aria-pressed", String(next)); button.setAttribute("aria-label", next ? "Remove from saved videos" : "Save video"); button.title = next ? "Remove from saved videos" : "Save video"; button.textContent = next ? "♥" : "♡"; });
    return button;
  }
  function popularityValue(item) {
    const rawViews = item?.views ?? item?.source_views; const sourceViews = rawViews !== null && rawViews !== undefined && rawViews !== "" && Number.isSafeInteger(Number(rawViews)) && Number(rawViews) >= 0 ? Number(rawViews) : 0;
    const referrals = Math.max(0, Number(item?.outbound_clicks || 0)); const total = sourceViews + referrals; return Number.isSafeInteger(total) && total > 0 ? total : 0;
  }
  function popularityElement(item, detail = false) {
    const total = popularityValue(item); if (!total) return null;
    return h("span", { class:detail ? "detail-popularity" : "card-popularity", title:"Source-reported views plus Pornigo referrals", "aria-label":`Popularity ${total.toLocaleString()}` }, h("span", { "aria-hidden":"true" }, "◉"), h("strong", {}, total.toLocaleString()), h("span", { class:"pop-label" }, tr("popularity")));
  }
  function trackOutboundClick(scene) {
    const body = { video_id:scene?.id, title:scene?.title, thumbnail_url:scene?.thumbnail, duration:scene?.duration, source_site:scene?.source_site, source_url:scene?.source_url, source_views:scene?.views }; const payload = JSON.stringify(body);
    try { if (navigator.sendBeacon && navigator.sendBeacon("/api/outbound-click", new Blob([payload], { type:"application/json" }))) return; } catch {}
    fetch("/api/outbound-click", { method:"POST", credentials:"same-origin", keepalive:true, headers:{"content-type":"application/json"}, body:payload }).catch(() => {});
  }
  function renderSavedPage(ctx) {
    const saved = readSavedVideos(); ctx.view.append(h("h1", {}, tr("savedTitle")), h("p", { class:"mu" }, tr("savedCopy")));
    if (!saved.length) { ctx.view.append(h("div", { class:"saved-empty" }, tr("noSaved"), " ", h("a", { href:"/search" }, tr("browseVideos")))); return; }
    const grid = h("div", { class:"grid" });
    const normalized = saved.map(item => ({ ...item, id:"pvdb-" + String(item.id).replace(/^pvdb-/,"") }));
    grid.replaceChildren(...normalized.map(card));
    ctx.view.append(grid);
    applySceneTitleTranslations(normalized, grid, ctx);
  }
  async function renderDiscoveryPage(ctx, title, endpoint, description, emptyMessage) {
    const query = endpoint === "/videos/trending" ? { period:"7d", per_page:36 } : { per_page:36 };
    const data = await api(endpoint, query, ctx.signal); if (!current(ctx)) return;
    ctx.view.append(h("h1", {}, title), h("p", { class:"mu" }, description));
    const items = Array.isArray(data.results) ? data.results : [];
    if (!items.length) ctx.view.append(h("div", { class:"saved-empty" }, emptyMessage)); else { const grid = h("div", { class:"grid" }); renderVideoResults(grid, { ...data, results:items }, ctx); ctx.view.append(grid); }
  }
  const slug = value => String(value || "").toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
  const safeMedia = value => {
    try {
      const u = new URL(value);
      return u.protocol === "https:" && (u.hostname === "perverzija.com" || u.hostname.endsWith(".perverzija.com") || u.hostname === "kickass.com" || u.hostname.endsWith(".kickass.com")) && !u.username && !u.password && !u.port ? u.href : null;
    } catch { return null; }
  };
  const safeSourceUrl = value => {
    try { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password && !u.port ? u.href : null; }
    catch { return null; }
  };
  const INTEREST_KEY = "pornigo-interest-history-v1";
  function readCategoryInterests() {
    try {
      const now = Date.now();
      const items = JSON.parse(localStorage.getItem(INTEREST_KEY) || "[]");
      return Array.isArray(items) ? items.filter(x => x && /^[a-z0-9-]{1,100}$/.test(x.slug) && Number(x.expires) > now).slice(0, 12) : [];
    } catch { return []; }
  }
  function rememberCategoryInterest(slugValue) {
    if (!slugValue || !/^[a-z0-9-]{1,100}$/.test(slugValue)) return;
    const items = readCategoryInterests().filter(x => x.slug !== slugValue);
    items.unshift({ slug: slugValue, expires: Date.now() + 30 * 24 * 60 * 60 * 1000 });
    try { localStorage.setItem(INTEREST_KEY, JSON.stringify(items.slice(0, 12))); } catch {}
  }
  document.addEventListener("click", event => {
    const link = event.target.closest?.('a[href^="/video/"]');
    if (!link) return;
    const category = activeCategoryContext();
    if (category) rememberCategoryInterest(category);
  }, true);
  function personalizedCategorySection(ctx) {
    const interest = readCategoryInterests()[0];
    if (!interest) return null;
    return section(ctx, trExtra("interests"),
      "/catalogue/categories/" + interest.slug + "/videos", { per_page: 8 }, null, "/category/" + interest.slug);
  }

  const activeCategoryContext = () => {
    const fromQuery = new URLSearchParams(location.search).get("from_category");
    const fromPath = location.pathname.match(/^\/category\/([a-z0-9-]{1,100})\/?$/i)?.[1];
    const value = fromQuery || fromPath;
    return value && /^[a-z0-9-]{1,100}$/i.test(value) ? value.toLowerCase() : null;
  };
  const current = ctx => ctx.version === routeVersion && !ctx.signal.aborted && ctx.view.isConnected;

  const adCache = new Map();
  async function getAds(placement) {
    if (!adCache.has(placement)) adCache.set(placement, api("/ads", { placement }).catch(() => ({ ads: [] })));
    return adCache.get(placement);
  }
  function recordAdEvent(ad, placement, eventType) {
    const body = JSON.stringify({ id: ad.id, placement, event_type: eventType });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon("/api/ad-events", new Blob([body], { type: "application/json" }))) return;
    } catch {}
    fetch("/api/ad-events", { method: "POST", credentials: "same-origin", keepalive: true,
      headers: { "content-type": "application/json" }, body }).catch(() => {});
  }
  function adSlot(placement, ctx) {
    const topBanner = placement === "home_top";
    const slot = h("div", {
      class: topBanner ? "ad-slot ad-slot-top ad-slot-empty" : "ad-slot",
      "aria-label": "Advertisement",
      "data-placement": placement
    });
    const keepTopSpace = () => {
      if (!topBanner) slot.remove();
      else { slot.replaceChildren(); slot.classList.add("ad-slot-empty"); }
    };
    getAds(placement).then(data => {
      if (!current(ctx) || !slot.isConnected) return;
      const ad = (data.ads || []).find(item => item.format === "banner" && item.image_url && item.target_url);
      if (!ad) { keepTopSpace(); return; }
      const image = h("img", { src: ad.image_url, alt: ad.name, loading: "lazy", decoding: "async" });
      const link = h("a", { class: "ad-banner", href: ad.target_url, target: "_blank",
        rel: "sponsored nofollow noopener", "aria-label": `Sponsored: ${ad.name}`,
        onClick: () => recordAdEvent(ad, placement, "click") },
        image, h("span", { class: "ad-banner-label" }, "Advertisement"));
      const impression = () => recordAdEvent(ad, placement, "impression");
      if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver(entries => {
          if (entries.some(entry => entry.isIntersecting)) { impression(); observer.disconnect(); }
        }, { threshold: 0.25 });
        observer.observe(slot);
      } else impression();
      image.addEventListener("error", keepTopSpace, { once: true });
      slot.classList.remove("ad-slot-empty");
      slot.replaceChildren(link);
    }).catch(keepTopSpace);
    return slot;
  }
  async function showPreRoll(source, scene = null) {
    let ad = null;
    try {
      const data = await getAds("preroll");
      ad = (data.ads || []).find(item => item.format === "video" && item.media_url && item.target_url);
    } catch {}
    if (!ad) { trackOutboundClick(scene); location.assign(source); return; }

    const overlay = h("div", { class: "preroll-overlay", role: "dialog", "aria-modal": "true", "aria-label": "Advertisement before source video" });
    const close = h("button", { class: "preroll-close", type: "button" }, "Return to Pornigo");
    const video = h("video", { class: "preroll-video", src: ad.media_url, controls: true, playsinline: true, preload: "auto" });
    const countdown = h("p", { class: "preroll-countdown", role: "status" }, `You can skip this ad after ${ad.skip_after_seconds} seconds.`);
    const skip = h("button", { type: "button", disabled: true }, `Skip in ${ad.skip_after_seconds}s`);
    const continueButton = h("button", { type: "button", hidden: true }, "Continue to video");
    const sponsor = h("a", { href: ad.target_url, target: "_blank", rel: "sponsored nofollow noopener",
      onClick: () => recordAdEvent(ad, "preroll", "click") }, "Visit advertiser");
    let impressionRecorded = false;
    let finished = false;
    const revealContinue = eventType => {
      if (finished) return;
      finished = true;
      video.pause();
      skip.hidden = true;
      continueButton.hidden = false;
      countdown.textContent = eventType === "skip" ? "Advertisement skipped." :
        eventType === "error" ? "The advertisement could not be played." : "Advertisement completed.";
      if (eventType === "skip" || eventType === "complete") recordAdEvent(ad, "preroll", eventType);
    };
    video.muted = true;
    video.addEventListener("playing", () => {
      if (!impressionRecorded) { impressionRecorded = true; recordAdEvent(ad, "preroll", "impression"); }
    });
    video.addEventListener("timeupdate", () => {
      const remaining = Math.max(0, Math.ceil(ad.skip_after_seconds - video.currentTime));
      if (remaining > 0) skip.textContent = `Skip in ${remaining}s`;
      else {
        skip.disabled = false;
        skip.textContent = "Skip ad";
        countdown.textContent = "You can skip the advertisement now.";
      }
    });
    video.addEventListener("ended", () => revealContinue("complete"), { once: true });
    video.addEventListener("error", () => revealContinue("error"), { once: true });
    skip.addEventListener("click", () => {
      if (!skip.disabled && video.currentTime >= ad.skip_after_seconds) revealContinue("skip");
    });
    continueButton.addEventListener("click", () => {
      recordAdEvent(ad, "preroll", "continue");
      trackOutboundClick(scene);
      location.assign(source);
    });
    close.addEventListener("click", () => overlay.remove());
    overlay.append(h("div", { class: "preroll-panel" },
      h("div", { class: "preroll-heading" }, h("b", {}, "Sponsored video"), close),
      video, countdown, h("div", { class: "preroll-actions" }, skip, continueButton, sponsor),
      h("p", { class: "preroll-note" }, "The original video is hosted by the source site, not by Pornigo.")
    ));
    document.body.append(overlay);
    video.play().catch(() => { countdown.textContent = "Press play to view this advertisement."; });
  }

  async function api(path, query = {}, signal) {
    const url = new URL(`/api${path}`, location.origin);
    for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, value);
    const response = await fetch(url, { signal, headers: { accept: "application/json" } });
    if (!response.ok) {
      let message = response.status === 404 ? "This item is no longer available." : response.status === 429 ? "Too many requests. Wait a minute and retry." : "The request could not be completed. Try again shortly.";
      try { const error = await response.json(); if (typeof error.error === "string" && error.error) message = error.error; } catch {}
      const failure = new Error(message);
      failure.status = response.status;
      throw failure;
    }
    return response.json();
  }

  function relativeDate(value) {
    if (!value) return "";
    const date = new Date(`${value}T00:00:00`);
    if (Number.isNaN(date.getTime())) return "";
    const days = Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000));
    const relative = new Intl.RelativeTimeFormat(currentLanguage, { numeric: "auto" });
    if (days < 30) return relative.format(-days, "day");
    const months = Math.floor(days / 30);
    if (months < 12) return relative.format(-months, "month");
    const years = Math.floor(days / 365);
    return relative.format(-years, "year");
  }

  const SCENE_TITLE_TRANSLATION_BATCH_SIZE = 8;
  const SCENE_TITLE_TRANSLATION_DEBOUNCE_MS = 80;
  const pendingSceneTitleTranslations = new Map();
  const inFlightSceneTitleTranslations = new Map();
  const sceneTitleTranslationCache = new Map();
  const SCENE_TITLE_TRANSLATION_STORAGE_KEY = "pornigo-title-translations-v1";
  const SCENE_TITLE_TRANSLATION_CACHE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
  let sceneTitleTranslationFlushTimer = null;
  let sceneTitleTranslationPersistTimer = null;
  let sceneTitleTranslationFlushActive = false;
  restoreSceneTitleTranslationCache();

  async function performSceneTitleTranslations(items, ctx, { includeDescriptions = false, language: requestedLanguage = currentLanguage } = {}) {
    const language = requestedLanguage;
    const eligible = (Array.isArray(items) ? items : []).filter(item =>
      item && item.id && item.title && /^\d{1,12}$/.test(String(item.id).replace(/^pvdb-/, ""))
    ).slice(0, 72);
    const translations = {};
    const descriptions = {};
    const errors = [];
    const failedTitles = new Set();
    const diagnostics = {
      language, received_items: Array.isArray(items) ? items.length : 0,
      eligible_items: eligible.length, batches: 0, requests_started: 0,
      responses_received: 0, response_statuses: [], response_language: null,
      returned_translations: 0, failed_titles: 0, applied_titles: 0,
      skipped_reason: eligible.length ? null : "NO_ELIGIBLE_ITEMS"
    };
    for (let offset=0;offset<eligible.length;offset+=12) {
      if (ctx?.signal?.aborted || currentLanguage !== language) break;
      const batch = eligible.slice(offset,offset+12);
      diagnostics.batches += 1;
      try {
        diagnostics.requests_started += 1;
        const response = await fetch("/api/translate-titles", {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          signal: ctx?.signal,
          body: JSON.stringify({
            language,
            items: batch.map(item => ({
              id: String(item.id).replace(/^pvdb-/, ""),
              title: String(item.title).slice(0, 500),
              description: (includeDescriptions || item.__includeDescription) ? String(item.description || "").slice(0, 1200) : "",
              source_language: item.original_language || null,
              preserve: [
                ...(Array.isArray(item.performers) ? item.performers.map(person => person?.name) : []),
                item.studio?.name,
                item.network?.name
              ].filter(Boolean).slice(0, 12)
            }))
          })
        });
        diagnostics.responses_received += 1;
        diagnostics.response_statuses.push(response.status);
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          errors.push(data?.code || `HTTP_${response.status}`);
          for (const failure of data?.failed_titles || []) {
            if (failure?.id) failedTitles.add(String(failure.id));
            if (failure?.code) errors.push(String(failure.code).slice(0, 80));
            if (failure?.diagnostic) errors.push(String(failure.diagnostic).slice(0, 240));
          }
          continue;
        }
        if (!data || data.language !== language || typeof data.translations !== "object") {
          errors.push("INVALID_TRANSLATION_RESPONSE");
          continue;
        }
        diagnostics.response_language = data.language || null;
        Object.assign(translations, data.translations || {});
        Object.assign(descriptions, data.descriptions || {});
        for (const failure of data.failed_titles || []) {
          if (failure?.id) failedTitles.add(String(failure.id));
          if (failure?.code) errors.push(String(failure.code).slice(0, 80));
          if (failure?.diagnostic) errors.push(String(failure.diagnostic).slice(0, 240));
        }
        if (Array.isArray(data.failed_titles) && data.failed_titles.length) errors.push("PARTIAL_TRANSLATION_FAILURE");
      } catch (error) {
        if (error.name === "AbortError") break;
        errors.push("NETWORK_ERROR");
      }
    }
    diagnostics.returned_translations = Object.keys(translations).length;
    diagnostics.failed_titles = failedTitles.size;
    if (eligible.length && diagnostics.returned_translations === 0 && diagnostics.failed_titles === 0 && errors.length === 0) {
      errors.push("NO_TRANSLATIONS_RETURNED");
      diagnostics.skipped_reason = "SERVER_RETURNED_ZERO_TRANSLATIONS";
    }
    console.debug("[PORNIGO_TITLE_TRANSLATION]", { ...diagnostics, errors: [...errors] });
    return { titles: translations, descriptions, errors, failedTitles: [...failedTitles], diagnostics };
  }
  function sceneTitleTranslationKey(item, language) {
    const id = String(item?.id || "").replace(/^pvdb-/, "");
    // Cards and detail pages share one key; descriptions are added to the same entry.
    return JSON.stringify([language, id, String(item?.title || "")]);
  }

  function restoreSceneTitleTranslationCache() {
    try {
      const raw = localStorage.getItem(SCENE_TITLE_TRANSLATION_STORAGE_KEY);
      const entries = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(entries)) return;
      const cutoff = Date.now() - SCENE_TITLE_TRANSLATION_CACHE_TTL_MS;
      for (const entry of entries.slice(-300)) {
        if (!Array.isArray(entry) || entry.length < 3) continue;
        const [key, cached, savedAt] = entry;
        if (typeof key !== "string" || !cached || !Number.isFinite(Number(savedAt)) || Number(savedAt) < cutoff) continue;
        const title = typeof cached.title === "string" ? cached.title : "";
        const description = typeof cached.description === "string" ? cached.description : "";
        if (!title && !description) continue;
        sceneTitleTranslationCache.set(key, {
          title, description, errors: [], failed: !title,
          diagnostics: { local_cache: true, returned_translations: title ? 1 : 0 }
        });
      }
    } catch {}
  }

  function persistSceneTitleTranslationCache() {
    try {
      const savedAt = Date.now();
      const entries = [...sceneTitleTranslationCache.entries()].map(([key, value]) => [
        key, { title: value.title || "", description: value.description || "" }, savedAt
      ]);
      localStorage.setItem(SCENE_TITLE_TRANSLATION_STORAGE_KEY, JSON.stringify(entries.slice(-300)));
    } catch {}
  }

  function scheduleSceneTitleTranslationPersistence() {
    if (sceneTitleTranslationPersistTimer !== null) return;
    sceneTitleTranslationPersistTimer = setTimeout(() => {
      sceneTitleTranslationPersistTimer = null;
      persistSceneTitleTranslationCache();
    }, 250);
  }

  function cacheSceneTitleTranslation(key, value) {
    const previous = sceneTitleTranslationCache.get(key) || {};
    const merged = {
      ...previous,
      ...value,
      title: value.title || previous.title || "",
      description: value.description || previous.description || ""
    };
    if (!merged.title && !merged.description) return;
    merged.failed = !merged.title;
    sceneTitleTranslationCache.delete(key);
    sceneTitleTranslationCache.set(key, merged);
    while (sceneTitleTranslationCache.size > 300) {
      sceneTitleTranslationCache.delete(sceneTitleTranslationCache.keys().next().value);
    }
    scheduleSceneTitleTranslationPersistence();
  }

  function scheduleSceneTitleTranslationFlush() {
    if (sceneTitleTranslationFlushTimer !== null || sceneTitleTranslationFlushActive) return;
    sceneTitleTranslationFlushTimer = setTimeout(() => {
      sceneTitleTranslationFlushTimer = null;
      flushSceneTitleTranslations();
    }, SCENE_TITLE_TRANSLATION_DEBOUNCE_MS);
  }

  async function flushSceneTitleTranslations() {
    if (sceneTitleTranslationFlushActive) return;
    sceneTitleTranslationFlushActive = true;
    try {
      while (pendingSceneTitleTranslations.size) {
        // Requests for a language the visitor has since left are resolved without
        // spending another Workers AI call.
        for (const [key, request] of pendingSceneTitleTranslations) {
          if (request.language === currentLanguage) continue;
          pendingSceneTitleTranslations.delete(key);
          request.resolve({
            errors: ["LANGUAGE_CHANGED"], failed: false,
            diagnostics: { language: request.language, returned_translations: 0 }
          });
        }
        const first = pendingSceneTitleTranslations.values().next().value;
        if (!first) break;
        const language = first.language;
        const batch = [];
        for (const [key, request] of pendingSceneTitleTranslations) {
          if (request.language !== language || batch.length >= SCENE_TITLE_TRANSLATION_BATCH_SIZE) continue;
          pendingSceneTitleTranslations.delete(key);
          inFlightSceneTitleTranslations.set(key, request);
          batch.push(request);
        }
        if (!batch.length) continue;

        let translatedData;
        try {
          // Keep one active AI request at a time for Workers AI stability, but
          // coalesce section requests and remove duplicate scene IDs first.
          translatedData = await performSceneTitleTranslations(
            batch.map(request => ({ ...request.item, __includeDescription: request.includeDescriptions })),
            null,
            { language }
          );
        } catch (error) {
          translatedData = {
            titles: {}, descriptions: {},
            errors: [error?.name === "AbortError" ? "REQUEST_ABORTED" : "NETWORK_ERROR"],
            failedTitles: [],
            diagnostics: { language, returned_translations: 0 }
          };
        }

        for (const request of batch) {
          const id = String(request.item?.id || "").replace(/^pvdb-/, "");
          const previous = sceneTitleTranslationCache.get(request.key) || {};
          const freshTitle = translatedData.titles?.[id] || "";
          const freshDescription = translatedData.descriptions?.[id] || "";
          const value = {
            title: freshTitle || previous.title || "",
            description: freshDescription || previous.description || "",
            errors: translatedData.errors || [],
            failed: !freshTitle && !previous.title && (translatedData.failedTitles || []).includes(id),
            diagnostics: translatedData.diagnostics || { language }
          };
          inFlightSceneTitleTranslations.delete(request.key);
          cacheSceneTitleTranslation(request.key, value);
          request.resolve(value);
        }
      }
    } finally {
      sceneTitleTranslationFlushActive = false;
      if (pendingSceneTitleTranslations.size) scheduleSceneTitleTranslationFlush();
    }
  }

  function requestSceneTitleTranslation(item, language, includeDescriptions) {
    const key = sceneTitleTranslationKey(item, language);
    const cached = sceneTitleTranslationCache.get(key);
    if (cached?.title && (!includeDescriptions || !item.description || cached.description)) {
      return Promise.resolve(cached);
    }
    const inFlight = inFlightSceneTitleTranslations.get(key);
    if (inFlight) {
      return inFlight.promise.then(result => {
        if (!includeDescriptions || !item.description || result.description || !result.title) return result;
        return requestSceneTitleTranslation(item, language, true);
      });
    }
    const pending = pendingSceneTitleTranslations.get(key);
    if (pending) {
      if (includeDescriptions && item.description) {
        pending.includeDescriptions = true;
        pending.item = { ...pending.item, ...item };
      }
      return pending.promise;
    }
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    pendingSceneTitleTranslations.set(key, {
      key, item, language, includeDescriptions: Boolean(includeDescriptions), promise, resolve
    });
    scheduleSceneTitleTranslationFlush();
    return promise;
  }

  async function translateSceneTitles(items, ctx, options = {}) {
    const language = currentLanguage;
    const eligible = (Array.isArray(items) ? items : []).filter(item =>
      item && item.id && item.title && /^\d{1,12}$/.test(String(item.id).replace(/^pvdb-/, ""))
    );
    const results = await Promise.all(eligible.map(item =>
      requestSceneTitleTranslation(item, language, Boolean(options.includeDescriptions))
    ));
    const translations = {};
    const descriptions = {};
    const errors = [];
    const failedTitles = new Set();
    const batches = new Set();
    for (let index = 0; index < eligible.length; index++) {
      const id = String(eligible[index].id).replace(/^pvdb-/, "");
      const result = results[index] || {};
      if (result.title) translations[id] = result.title;
      if (result.description) descriptions[id] = result.description;
      for (const error of result.errors || []) if (!errors.includes(error)) errors.push(error);
      if (result.failed) failedTitles.add(id);
      if (result.diagnostics) batches.add(result.diagnostics);
    }
    const batchDiagnostics = [...batches];
    const diagnostics = {
      language,
      received_items: Array.isArray(items) ? items.length : 0,
      eligible_items: eligible.length,
      batches: batchDiagnostics.length,
      requests_started: batchDiagnostics.length,
      responses_received: batchDiagnostics.length,
      response_statuses: [...new Set(batchDiagnostics.flatMap(value => value.response_statuses || []))],
      response_language: batchDiagnostics.some(value => value.response_language === language) ? language : null,
      returned_translations: Object.keys(translations).length,
      failed_titles: failedTitles.size,
      applied_titles: 0,
      skipped_reason: eligible.length ? null : "NO_ELIGIBLE_ITEMS"
    };
    if (eligible.length && diagnostics.returned_translations === 0 && failedTitles.size === 0 && errors.length === 0) {
      errors.push("NO_TRANSLATIONS_RETURNED");
      diagnostics.skipped_reason = "SERVER_RETURNED_ZERO_TRANSLATIONS";
    }
    console.debug("[PORNIGO_TITLE_TRANSLATION] coalesced request", { ...diagnostics, errors: [...errors] });
    return { titles: translations, descriptions, errors, failedTitles: [...failedTitles], diagnostics };
  }
  async function applySceneTitleTranslations(items, container, ctx) {
    const language = currentLanguage;
    const translatedData = await translateSceneTitles(items, ctx);
    if (!current(ctx) || currentLanguage !== language || !container?.isConnected) {
      console.warn("[PORNIGO_TITLE_TRANSLATION] apply stage skipped", {
        language, route_is_current: current(ctx), language_is_current: currentLanguage === language,
        container_connected: Boolean(container?.isConnected)
      });
      return;
    }
    let appliedTitles = 0;
    for (const item of items || []) {
      const id = String(item?.id || "").replace(/^pvdb-/, "");
      const translated = translatedData.titles[id];
      const translatedDescription = translatedData.descriptions[id];
      if (typeof translated === "string" && translated.trim()) item.display_title = translated.trim();
      if (typeof translatedDescription === "string" && translatedDescription.trim()) item.display_description = translatedDescription.trim();
      const node = [...container.querySelectorAll("[data-scene-id]")].find(element => element.getAttribute("data-scene-id") === id);
      if (node && item.display_title) {
        node.textContent = item.display_title;
        appliedTitles += 1;
        node.title = item.title || "";
        const link = node.closest("a.card");
        if (link) link.setAttribute("aria-label", "Open Pornigo details: " + item.display_title);
      }
      const descriptionNode = [...container.querySelectorAll("[data-scene-description]")].find(element => element.getAttribute("data-scene-description") === id);
      if (descriptionNode && item.display_description) descriptionNode.textContent = item.display_description;
    }
    translatedData.diagnostics.applied_titles = appliedTitles;
    if (translatedData.diagnostics.returned_translations > 0 && appliedTitles === 0) {
      translatedData.errors.push("TRANSLATIONS_NOT_APPLIED_TO_CARDS");
    }
    console.debug("[PORNIGO_TITLE_TRANSLATION] apply stage", translatedData.diagnostics);
    const showFailure = translatedData.errors.length > 0 || translatedData.failedTitles.length > 0;
    const existingStatus = container.querySelector(".translation-status");
    if (showFailure && !existingStatus) {
      const label = TRANSLATION_STATUS_LABELS[language] || TRANSLATION_STATUS_LABELS.en;
      const diagnostic = translatedData.errors.filter(value => !["PARTIAL_TRANSLATION_FAILURE","NETWORK_ERROR","INVALID_TRANSLATION_RESPONSE"].includes(value)).slice(0, 3).join(" · ");
      container.prepend(h("p", { class:"mu translation-status", role:"status", style:"grid-column:1 / -1", title: diagnostic }, diagnostic ? `${label} (${diagnostic})` : label));
    } else if (!showFailure && existingStatus) {
      existingStatus.remove();
    }
  }
  const card = item => {
    const preview = safeMedia(item.preview_url);
    const poster = safeMedia(item.thumbnail);
    const sourceType = item.source_link_type || "watch";
    const sourceName = item.source_site || (sourceType === "database" ? "Perverzija DB" : sourceType === "official" ? "Official site" : "Perverzija");
    const image = poster ? h("img", { src: poster, alt: item.title || "Original video cover", loading: "lazy", decoding: "async" }) : null;
    const media = h("div", { class: "th" }, image,
      preview ? h("video", { class: "card-preview", src: preview, muted: true, playsinline: true, preload: "metadata", loop: true }) : null,
      item.duration ? h("span", { class: "duration" }, item.duration) : null,
      h("span", { class: "preview-label" }, preview ? "PREVIEW" : "COVER"));
    const categoryContext = activeCategoryContext();
    const destination = "/video/" + String(item.id).replace(/^pvdb-/, "") + "-" + slug(item.title) + (categoryContext ? "?from_category=" + encodeURIComponent(categoryContext) : "");
    const link = h("a", { class: "card", href: destination, "aria-label": "Open Pornigo details: " + (item.display_title || item.title || "scene") },
      media, h("b", { class: "card-title", "data-scene-id": String(item.id || "").replace(/^pvdb-/, "") }, item.display_title || item.title || "Untitled"),
      item.description ? h("p", { class: "card-description", "data-scene-description": String(item.id || "").replace(/^pvdb-/, "") }, item.display_description || item.description) : null,
      h("div", { class: "card-meta" },
        h("span", { class: "card-source" }, item.source_site || sourceName),
        relativeDate(item.last_updated || item.published_at) ? h("time", { class: "card-date", datetime: item.last_updated || item.published_at }, relativeDate(item.last_updated || item.published_at)) : null),
      h("small", { class: "card-submeta" }, [item.studio?.name || item.network?.name || "", item.duration || ""].filter(Boolean).join(" · ")),
      popularityElement(item));
    const shell = h("div", { class: "card-shell" }, link, saveVideoButton(item));
    if (image) image.addEventListener("error", () => shell.remove(), { once: true });
    if (preview) {
      const video = media.querySelector("video"); let previewTimer = null;
      const stopPreview = () => { clearTimeout(previewTimer); video.pause(); try { video.currentTime = 0; } catch {} };
      const startPreview = () => { clearTimeout(previewTimer); try { video.currentTime = 0; } catch {} video.play().catch(() => {}); previewTimer = setTimeout(stopPreview, 8000); };
      link.addEventListener("pointerenter", startPreview); link.addEventListener("pointerleave", stopPreview);
      link.addEventListener("focusin", startPreview); link.addEventListener("focusout", stopPreview);
    }
    return shell;
  };
  // Source previews are shown only when the provider supplies a validated preview URL.
  function renderVideoResults(box, data, ctx) {
    const items = Array.isArray(data?.results) ? data.results : [];
    if (!items.length) {
      box.replaceChildren(h("p", { class: "mu" },
        "No matching scenes were returned by the source. Try another search or filter."));
      return;
    }
    const cards = items.map(item => card(item));
    const content = [h("p", { class: "mu" }, runtimeLabel("matchingVideosLoaded").replace("{count}", new Intl.NumberFormat(currentLanguage).format(items.length))), ...cards];
    if (items.length >= 8) content.splice(9, 0, adSlot("feed_inline", ctx));
    box.replaceChildren(...content);
    applySceneTitleTranslations(items, box, ctx);
  }

  function section(ctx, title, path, query = {}, onLoaded = null, viewAllHref = null) {
    const box = h("div", { class: "grid" }, h("p", { class: "mu" }, "Loading…"));
    const el = h("section", {}, h("h2", {}, title), box);
    if (viewAllHref) el.append(h("a", { class: "section-more", href: viewAllHref }, runtimeLabel("viewAll")));
    const load = async () => {
      box.replaceChildren(h("p", { class: "mu" }, "Loading…"));
      try {
        const data = await api(path, query, ctx.signal);
        if (!current(ctx)) return;
        renderVideoResults(box, data, ctx);
        onLoaded?.(data, el);
        ctx.restoreScroll?.();
      } catch (error) {
        if (!current(ctx) || error.name === "AbortError") return;
        const retry = h("button", { type: "button" }, trExtra("retry"));
        retry.onclick = load;
        box.replaceChildren(h("p", { class: "mu" }, path === "/videos/most-clicked" ? tr("noClicks") : trExtra("trendingFallback")), retry);
        ctx.restoreScroll?.();
      }
    };
    load();
    return el;
  }

  function relatedSection(ctx, title, query = {}, excludedId = null, sharedSeen = new Set(), viewAllHref = null, path = "/catalogue/videos") {
    const box = h("div", { class: "grid" }, h("p", { class: "mu" }, "Loading…"));
    const more = viewAllHref ? h("a", { class: "related-more", href: viewAllHref, hidden: true }, runtimeLabel("viewMore")) : null;
    const el = h("section", { class: "related-section" }, h("h2", {}, title), box, more);
    let loading = false;
    const load = async () => {
      if (loading || !current(ctx)) return;
      loading = true;
      try {
        const data = await api(path, { ...query, page: 1, per_page: 9 }, ctx.signal);
        if (!current(ctx)) return;
        const results = Array.isArray(data.results) ? data.results : [];
        const fresh = results.filter(item => {
          const id = String(item.id || "");
          if (!id || id === String(excludedId || "") || sharedSeen.has(id)) return false;
          sharedSeen.add(id);
          return true;
        }).slice(0, 9);
        if (!fresh.length) { el.remove(); return; }
        box.replaceChildren(...fresh.map(card));
        applySceneTitleTranslations(fresh, box, ctx);
        if (more) more.hidden = !data.next_page;
      } catch (error) {
        if (!current(ctx) || error.name === "AbortError") return;
        const retry = h("button", { type: "button" }, "Retry");
        retry.addEventListener("click", load, { once: true });
        box.replaceChildren(h("p", { class: "mu" }, error.message), retry);
      } finally {
        loading = false;
      }
    };
    load();
    return el;
  }

  const taxonomyLinks = (kind, items = []) => {
    const page = { categories: "category", performers: "performer", studios: "studio", tags: "tag" }[kind];
    if (kind === "categories") {
      return h("div", { class: "category-grid" }, items.map((item, index) =>
        h("a", { class: `category-tile category-tone-${index % 6}`, href: `/${page}/${item.slug}` },
          h("span", { class: "category-index" }, String(index + 1).padStart(2, "0")),
          h("strong", {}, item.name),
          item.video_count ? h("small", {}, `${Number(item.video_count).toLocaleString()} scenes`) : h("small", {}, "Explore scenes")
        )
      ));
    }
    return h("div", { class: "chips" }, items.map(item => h("a", { href: `/${page}/${item.slug}` }, `${item.name}${item.video_count ? ` (${item.video_count})` : ""}`)));
  };

  function pager(query, pageInfo, path = location.pathname) {
    const page = Math.max(1, Math.min(10000, Number(query.page || pageInfo?.page || 1)));
    const reportedPages = Number(pageInfo?.pages || 0);
    const pages = Math.max(page, Math.min(10000, reportedPages || (pageInfo?.next_page ? page + 1 : page)));
    const hasNext = page < pages && (Boolean(pageInfo?.next_page) || page < reportedPages);
    if (page <= 1 && !hasNext) return null;
    const make = (n, label = String(n)) => {
      const values = { ...query, page: n };
      const url = `${path}?${new URLSearchParams(Object.entries(values).filter(([, value]) => value !== "" && value != null))}`;
      return h("a", { href: url, ...(n === page ? { "aria-current": "page" } : {}) }, label);
    };
    const numberList = [...new Set([1, ...Array.from({ length: 5 }, (_, i) => page + i - 2).filter(n => n > 1 && n < pages), ...(pages > 1 ? [pages] : [])])].sort((a,b) => a-b);
    const numbers = h("div", { class: "pager-pages" });
    let previous = 0;
    for (const n of numberList) {
      if (previous && n - previous > 1) numbers.append(h("span", { class: "pager-ellipsis", "aria-hidden": "true" }, "…"));
      numbers.append(make(n));
      previous = n;
    }
    const nav = h("nav", { class: "pager", "aria-label": "Pagination" });
    if (page > 1) nav.append(make(page - 1, "Previous"));
    nav.append(numbers);
    if (hasNext) nav.append(make(page + 1, "Next"));
    return nav;
  }

  function searchPage(ctx, query, fixed = {}, title = null, endpoint = "/search") {
    const filterForm = h("form", { class: "filters" });
    const select = (name, label, options) => {
      const control = h("select", { name, "aria-label": label }, options.map(([value, text]) => h("option", { value }, text)));
      control.value = query[name] || options[0][0];
      return control;
    };
    filterForm.append(
      select("sort", "Sort", [["newest", "Recently added"], ["-release_date", "Latest release"], ["-duration", "Longest"], ["duration", "Shortest"]]),
      select("kind", "Type", [["", "All types"], ["scene", "Scenes"], ["movie", "Full movies"], ["vr", "VR"]]),
      select("min_duration", "Length", [["", "Any length"], ["600", "10+ minutes"], ["1800", "30+ minutes"]]),
      
    );
    const applyFilters = event => {
      event?.preventDefault();
      const values = { ...query, ...Object.fromEntries(new FormData(filterForm)), ...fixed };
      delete values.page;
      go(`${location.pathname}?${new URLSearchParams(Object.entries(values).filter(([, value]) => value))}`);
    };
    filterForm.addEventListener("submit", applyFilters);
    // A selected length filter should show the shortest matching clips first.
    // That way 10+ and 30+ start at their respective duration thresholds.
    const lengthControl = filterForm.querySelector('select[name="min_duration"]');
    const sortControl = filterForm.querySelector('select[name="sort"]');
    lengthControl.addEventListener("change", () => {
      sortControl.value = lengthControl.value ? "duration" : (query.sort === "duration" ? "newest" : sortControl.value);
      applyFilters();
    });
    filterForm.querySelectorAll("select").forEach(control => {
      if (control.name !== "min_duration") control.addEventListener("change", () => applyFilters());
    });
    const params = { ...query, ...fixed, per_page: 36 };
    ctx.deferScrollRestore = true;
    const nav = h("div");
    const list = section(ctx, title || (query.query ? `Results for “${query.query}”` : "Videos"), endpoint, params, data => nav.replaceChildren(pager({ ...query, ...fixed }, data, location.pathname)));
    ctx.view.append(filterForm, list, nav);
  }

  const profileFields = [
    ["gender", "Gender"], ["aliases", "Also credited as"], ["scene_count", "Scenes indexed"],
    ["first_scene", "First indexed scene"], ["last_scene", "Latest indexed scene"],
    ["top_studios", "Top studios"], ["costars", "Frequent co-stars"], ["top_tags", "Top tags"]
  ];
  function displayValue(value) {
    if (Array.isArray(value)) return value.filter(x => ["string", "number"].includes(typeof x)).join(", ");
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (typeof value === "string" || typeof value === "number") return String(value);
    return "";
  }
  async function performerProfile(ctx, slugValue) {
    try {
      const profile = await api(`/performers/${slugValue}`, {}, ctx.signal);
      if (!current(ctx)) return;
      const name = profile.name || slugValue.replace(/-/g, " ");
      const photo = safeMedia(profile.image || profile.photo);
      const details = profileFields.map(([key, label]) => {
        const value = displayValue(profile[key]);
        return value ? h("p", {}, h("b", {}, `${label}: `), value) : null;
      }).filter(Boolean);
      const links = [];
      if (profile.links && typeof profile.links === "object" && !Array.isArray(profile.links)) {
        for (const [label, raw] of Object.entries(profile.links)) {
          const candidate = typeof raw === "string" ? raw : raw?.url;
          try {
            const u = new URL(candidate);
            if (u.protocol === "https:") links.push(h("a", { href: u.href, target: "_blank", rel: "noopener noreferrer nofollow" }, label));
          } catch {}
        }
      }
      const head = h("section", { class: "performer-profile" },
        photo ? h("img", { class: "profile", src: photo, alt: name, loading: "lazy" }) : null,
        h("h1", {}, name), typeof profile.bio === "string" ? h("p", {}, profile.bio) : null,
        details.length ? h("div", { class: "profile-details" }, details) : null,
        links.length ? h("div", { class: "chips" }, links) : null
      );
      if (current(ctx)) ctx.view.prepend(head);
    } catch (error) {
      if (current(ctx) && error.name !== "AbortError") ctx.view.prepend(h("p", { class: "mu" }, "Performer details are temporarily unavailable."));
    }
  }

  async function taxonomyPage(ctx, type, query) {
    const data = await api("/catalogue/taxonomy", { type, page: query.page || 1, per_page: 100, query: query.query }, ctx.signal);
    if (!current(ctx)) return;
    ctx.view.append(h("h1", {}, type[0].toUpperCase() + type.slice(1)), data.results?.length ? taxonomyLinks(type, data.results) : h("p", { class: "mu" }, "Nothing found."), pager(query, data));
  }


  async function sendListingFeedback(payload) {
    const response = await fetch("/api/feedback", {
      method: "POST", credentials: "same-origin",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Your feedback could not be submitted.");
    return data;
  }

  function videoFeedbackPanel(videoId) {
    const panel = h("section", { class: "feedback-panel" },
      h("div", { class: "feedback-heading" },
        h("div", {}, h("p", { class: "feedback-kicker" }, "HELP IMPROVE PORNIGO"), h("h2", {}, "Was this listing accurate?")),
        h("span", { class: "feedback-private-label" }, "Private feedback")
      ),
      h("p", { class: "feedback-description" }, "Your response is sent privately to the Pornigo team. It will not appear as a public comment."),
    );
    const message = h("p", { class: "feedback-status", role: "status", "aria-live": "polite" });
    const actions = h("div", { class: "feedback-votes" });
    const accurate = h("button", { class: "feedback-vote", type: "button" }, "✓  Yes, accurate");
    const inaccurate = h("button", { class: "feedback-vote secondary", type: "button" }, "↗  Needs correction");
    const correctionForm = h("form", { class: "feedback-correction", hidden: true });
    const reason = h("select", { name: "reason", required: true },
      h("option", { value: "" }, "Choose what is incorrect"),
      h("option", { value: "wrong_title" }, "Incorrect title"),
      h("option", { value: "wrong_cover" }, "Incorrect or broken cover"),
      h("option", { value: "wrong_performer" }, "Incorrect performer"),
      h("option", { value: "wrong_category" }, "Incorrect category or tags"),
      h("option", { value: "broken_source" }, "Broken source link"),
      h("option", { value: "duplicate" }, "Duplicate listing"),
      h("option", { value: "other" }, "Something else")
    );
    const details = h("textarea", { name: "details", rows: "3", maxlength: "500", placeholder: "Optional details (up to 500 characters)" });
    const submit = h("button", { type: "submit" }, "Send correction");
    correctionForm.append(
      h("label", {}, "What needs correcting?", reason),
      h("label", {}, "Additional details", details),
      submit
    );
    const safety = h("a", { class: "feedback-safety-link", href: "/removal?video=" + encodeURIComponent(videoId) }, "Report a safety, privacy or rights issue");
    async function send(payload, button) {
      button.disabled = true;
      accurate.disabled = true;
      inaccurate.disabled = true;
      message.textContent = "Sending securely…";
      try {
        await sendListingFeedback(payload);
        message.textContent = "Thank you. Your feedback has been sent privately for review.";
        correctionForm.hidden = true;
        safety.hidden = true;
      } catch (error) {
        message.textContent = error.message;
        button.disabled = false;
        accurate.disabled = false;
        inaccurate.disabled = false;
      }
    }
    accurate.addEventListener("click", () => send({ video_id: videoId, feedback_type: "vote", vote: "accurate" }, accurate));
    inaccurate.addEventListener("click", () => {
      correctionForm.hidden = false;
      reason.focus();
      message.textContent = "Choose the item that needs correcting.";
    });
    correctionForm.addEventListener("submit", event => {
      event.preventDefault();
      if (!reason.value) { message.textContent = "Choose a correction category."; return; }
      send({ video_id: videoId, feedback_type: "correction", reason: reason.value, details: details.value }, submit);
    });
    actions.append(accurate, inaccurate);
    panel.append(actions, correctionForm, safety, message);
    return panel;
  }

  async function videoPage(ctx, rawId, query = {}) {
    const id = String(rawId || "").split("-")[0].replace(/^pvdb-/, "");
    if (!/^\d{1,12}$/.test(id)) throw new Error("Invalid video.");
    const scene = await api(`/scene/${id}`, {}, ctx.signal);
    if (!current(ctx)) return;
    scene.display_title = scene.title || "";
    scene.display_description = scene.description || "";
    const displayTitle = scene.display_title || scene.title;
    const poster = safeMedia(scene.thumbnail);
    const source = safeSourceUrl(scene.source_url);
    const sourceLabel = scene.source_site || "Original source";
    const posterContent = poster
      ? h("img", { class: "detail-poster", src: poster, alt: displayTitle || "Original video cover", loading: "eager" })
      : h("div", { class: "detail-poster detail-poster-empty" }, h("strong", {}, displayTitle || "Video"), h("span", {}, "Original cover unavailable"));
    const posterLink = source ? h("a", {
      class: "detail-poster-link",
      href: source,
      "aria-label": `Watch ${displayTitle || "video"} at ${sourceLabel}`
    }, posterContent, h("span", { class: "poster-play", "aria-hidden": "true" }, "▶")) : posterContent;
    if (source && posterLink instanceof HTMLElement) {
      posterLink.addEventListener("click", event => {
        if (event.button !== 0) return;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) { trackOutboundClick(scene); return; }
        event.preventDefault();
        showPreRoll(source, scene);
      });
      posterLink.addEventListener("auxclick", event => {
        if (event.button === 1) trackOutboundClick(scene);
      });
    }
    if (poster && posterLink instanceof HTMLElement) {
      posterContent.addEventListener("error", () => {
        posterLink.replaceChildren(h("div", { class: "detail-poster detail-poster-empty" }, "Original cover unavailable"));
      }, { once: true });
    }
    const player = h("section", { class: "detail-player" }, posterLink);
    const performers = Array.isArray(scene.performers) ? scene.performers : [];
    const tags = Array.isArray(scene.tags) ? scene.tags : [];
    const tagSlugs = Array.isArray(scene.tag_slugs) ? scene.tag_slugs : [];
    const tagLinks = tags.map((tag, i) => {
      const label = typeof tag === "string" ? tag : tag?.name;
      const tagSlug = typeof tag === "object" ? tag.slug : tagSlugs[i];
      return label && tagSlug ? h("a", { href: `/tag/${tagSlug}` }, label) : null;
    }).filter(Boolean);
    const performerLinks = performers.map(person => person?.name && person?.slug
      ? h("a", { href: `/performer/${person.slug}` }, person.name) : null).filter(Boolean);
    const studio = scene.studio?.name && scene.studio?.slug
      ? h("a", { href: `/studio/${scene.studio.slug}` }, scene.studio.name) : null;
    const detailTitleNode = h("h1", {}, displayTitle || "Untitled video");
    const detailDescriptionNode = scene.display_description
      ? h("p", { class: "detail-description" }, scene.display_description)
      : null;
    const detailInfo = h("section", { class: "detail-info" },
      detailTitleNode,
      detailDescriptionNode,
      saveVideoButton(scene, "detail-save"),
      popularityElement(scene, true),
      h("div", { class: "detail-source" },
        h("span", {}, runtimeLabel("availableToWatchOn"), " ", sourceLabel, scene.published_at ? ` · ${scene.published_at}` : ""),
        source ? h("a", { class: "source-website-link", href: source, rel: "nofollow noopener", onClick: event => { event.preventDefault(); showPreRoll(source, scene); } }, runtimeLabel("visitOriginalSource")) : null
      ),
      adSlot("detail_sidebar", ctx),
      studio ? h("p", {}, h("b", {}, runtimeLabel("studio") + " "), studio) : null,
      performerLinks.length ? h("div", { class: "detail-block" }, h("b", {}, runtimeLabel("performers")), h("div", { class: "chips" }, performerLinks)) : null,
      tagLinks.length ? (() => {
        const tagList = h("div", { class: "chips detail-tag-list" }, tagLinks);
        const expand = h("button", { type: "button", class: "tag-expand", hidden: true }, tagExpandLabel(false));
        expand.addEventListener("click", () => {
          const expanded = tagList.classList.toggle("is-expanded");
          expand.textContent = tagExpandLabel(expanded);
        });
        requestAnimationFrame(() => { expand.hidden = tagList.scrollHeight <= tagList.clientHeight + 2; });
        return h("div", { class: "detail-block" }, h("b", {}, runtimeLabel("tags")), tagList, expand);
      })() : null,
      h("p", { class: "detail-attribution" }, runtimeLabel("metadataAttribution"))
    );
    ctx.view.append(h("div", { class: "video-detail" }, player, detailInfo));
    translateSceneTitles([scene], ctx, { includeDescriptions: true }).then(result => {
      if (!current(ctx) || currentLanguage !== result.diagnostics.language) return;
      const translatedTitle = result.titles[id];
      const translatedDescription = result.descriptions[id];
      if (translatedTitle) {
        scene.display_title = translatedTitle;
        detailTitleNode.textContent = translatedTitle;
        if (posterContent instanceof HTMLImageElement) posterContent.alt = translatedTitle;
        if (posterLink instanceof HTMLAnchorElement) posterLink.setAttribute("aria-label", `Watch ${translatedTitle} at ${sourceLabel}`);
      }
      if (translatedDescription) {
        scene.display_description = translatedDescription;
        if (detailDescriptionNode) detailDescriptionNode.textContent = translatedDescription;
        else {
          const descriptionNode = h("p", { class: "detail-description" }, translatedDescription);
          detailTitleNode.after(descriptionNode);
        }
      }
      console.debug("[PORNIGO_TITLE_TRANSLATION] detail apply", {
        language: result.diagnostics.language,
        title_applied: Boolean(translatedTitle),
        description_applied: Boolean(translatedDescription)
      });
    }).catch(error => console.warn("[PORNIGO_TITLE_TRANSLATION] detail apply failed", error));
    ctx.view.append(videoFeedbackPanel(id));
    ctx.view.append(adSlot("detail_related", ctx));
    const relatedSeen = new Set([String(scene.id)]);
    if (performers[0]?.slug) {
      ctx.view.append(relatedSection(ctx, runtimeLabel("moreFrom").replace("{name}", performers[0].name), { performers: performers[0].slug }, scene.id, relatedSeen, "/performer/" + performers[0].slug));
    } else if (scene.studio?.slug) {
      ctx.view.append(relatedSection(ctx, runtimeLabel("moreFrom").replace("{name}", scene.studio.name), { studios: scene.studio.slug }, scene.id, relatedSeen, "/studio/" + scene.studio.slug));
    }
    const categorySlug = String(query.from_category || "");
    if (/^[a-z0-9-]{1,100}$/i.test(categorySlug)) {
      const categoryName = categorySlug.split("-").map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
      ctx.view.append(relatedSection(ctx, runtimeLabel("moreIn").replace("{name}", categoryName), {}, scene.id, relatedSeen, "/category/" + categorySlug, "/catalogue/categories/" + categorySlug + "/videos"));
    } else {
      const primaryTag = tagSlugs[0];
      if (primaryTag) ctx.view.append(relatedSection(ctx, runtimeLabel("similarVideos"), {}, scene.id, relatedSeen, "/tag/" + primaryTag, "/catalogue/tags/" + primaryTag + "/videos"));
    }
    ctx.restoreScroll?.();
    try {
      const response = await fetch("/catalog.json", { signal: ctx.signal });
      if (response.ok && current(ctx)) {
        const stores = await response.json();
        const eligible = (stores.stores || []).filter(store => store?.affiliate && store?.url);
        ctx.view.append(h("section", { class: "detail-stores" },
          h("h2", {}, runtimeLabel("partnerStores")),
          eligible.length ? h("div", { class: "store-grid" }, eligible.map(store => {
            const url = safeSourceUrl(store.url);
            return h("div", { class: "store-card" }, h("b", {}, store.name), h("p", {}, store.region || "Available regions"), url ? h("a", { href: url, target: "_blank", rel: "sponsored nofollow noopener" }, "Visit store") : null);
          })) : h("p", { class: "mu" }, "No verified partner stores are available for this visitor's region yet.")
        ));
      }
    } catch {}
  }

  async function storesPage(ctx) {
    const response = await fetch("/catalog.json", { signal: ctx.signal });
    if (!response.ok) throw new Error("Store catalogue could not be loaded.");
    const data = await response.json();
    if (!current(ctx)) return;
    const link = (url, label) => {
      try { const u = new URL(url); return u.protocol === "https:" ? h("a", { href: u.href, target: "_blank", rel: "sponsored nofollow noopener" }, label) : null; }
      catch { return null; }
    };
    ctx.view.append(h("h1", {}, "Stores and products"), h("p", { class: "mu" }, "Pornigo may earn a commission on purchases made through affiliate links."),
      data.stores?.length ? h("div", { class: "grid" }, data.stores.map(store => h("div", {}, h("b", {}, store.name), h("p", {}, store.region || ""), store.affiliate ? link(store.url, "Visit store") : null))) : h("p", {}, "No partner stores are listed yet."),
      h("div", { class: "grid" }, (data.products || []).map(product => h("div", { class: "card" }, h("b", {}, product.name), h("p", {}, `${product.price || ""} ${product.currency || ""}, ${product.merchant || ""}, checked ${product.updated || ""}`), link(product.url, "View at store")))));
  }

  const pages = {
    impressum: {
      title: "Impressum",
      kicker: "PROVIDER INFORMATION",
      intro: "Provider identification and legal contact information for Pornigo.",
      notice: "This page is not complete until the legal operator name, geographic address and a working direct contact channel have been configured and checked. Do not treat this placeholder as satisfying Austrian provider-identification duties.",
      contactKey: "operatorEmail",
      contactTitle: "Direct contact",
      contactLabel: "Email the service operator",
      sections: [
        ["Service description", ["Pornigo is an adults-only discovery catalogue that indexes third-party scene metadata and directs visitors to independent source websites. Pornigo does not host or stream the listed video files."]],
        ["Editorial and legal responsibility", ["The responsible provider and any additional person legally responsible for editorial content must be identified here after the operating structure has been confirmed. No person's name or address is guessed or inserted into this page."]],
        ["Commercial and dispute information", ["Applicable trade, company, VAT, professional or supervisory information, where required, must be added after the legal operator and its place of establishment have been verified."]]
      ]
    },
    terms: {
      title: "Terms of Use",
      kicker: "SERVICE RULES",
      intro: "Pornigo is an adults-only discovery catalogue. It organises scene metadata and directs visitors to independent third-party source websites; Pornigo does not upload, download, host or stream the listed video files.",
      notice: "This is a pre-launch draft, not the final contract. The operator legal identity and geographic address, working contact channels, applicable-law details and final legal review must be completed before commercial operation. The age screen is a self-declaration prompt, not robust age verification. Mandatory rights cannot be excluded.",
      contactKey: "contactEmail",
      contactTitle: "General enquiries",
      contactLabel: "Contact Pornigo",
      sections: [
        ["Age and lawful access", ["You may use Pornigo only if you are at least 18 years old (or older where the law requires) and accessing this type of material is lawful where you are. The age screen is a basic access prompt, not identity or age verification."]],
        ["What Pornigo provides", ["Pornigo indexes descriptive information such as titles, source names, categories, tags, performers and cover images where supplied by the source. Video files are not uploaded, stored or streamed by Pornigo. Watch destinations are controlled by independent third parties and may change or become unavailable."]],
        ["Prohibited material and conduct", ["Pornigo does not permit material involving minors, non-consensual sexual activity, coercion, trafficking, exploitation, or other unlawful content. Do not use the service to facilitate abuse, evade access controls, interfere with the site, or access it unlawfully. Report suspected violations through the Content Removal page."]],
        ["Third-party websites and source accuracy", ["When you follow a source or advertiser link, you leave Pornigo. The destination website is independently operated and applies its own terms, privacy practices, age controls and availability rules. Pornigo does not control the underlying video, the source website or its availability. Metadata, tags, dates, performer names and cover images are supplied by third parties and may be incomplete, outdated or incorrectly classified. A listing is not an endorsement."]],
        ["Rights and removal requests", ["Names, metadata, photographs and other materials may belong to their respective rights holders or source providers. If you believe a listing infringes your rights or should not appear, use the Content Removal page and provide the Pornigo listing URL, the original source URL and a clear explanation."]],
        ["Advertising and partner links", ["Paid advertising must be clearly identified. Some partner-store links may be affiliate links; where an affiliate relationship applies, it will be disclosed near the link. Advertisers and partner stores operate independently. Pornigo does not guarantee third-party products, services, prices, availability or claims."]],
        ["Visitor feedback and reports", ["Visitors can submit private accuracy votes, catalogue corrections and safety or rights notices. Submissions are not published as public comments. Do not include intimate images, copies of identity documents, another person's sensitive personal data, threats, harassment, illegal material or spam. No file uploads are accepted. Reports are reviewed by authorised Pornigo administrators and may result in correction, restriction or removal of a listing."]],
        ["Availability and responsibility", ["Catalogue data can be incomplete, inaccurate, delayed or removed by a source. Pornigo is provided on an as-available basis. To the extent permitted by applicable law, Pornigo does not guarantee uninterrupted access or the accuracy of third-party metadata. Mandatory statutory rights remain unaffected."]],
        ["Applicable law and disputes", ["The service operator's place of establishment, governing-law clause and any competent court or out-of-court dispute arrangements must be completed once the legal operator is confirmed. Nothing in these terms removes mandatory consumer or statutory rights that apply to a visitor."]],
        ["Updates", ["These terms may be revised as the service develops. The date shown above indicates the current pre-launch draft; material changes will be reflected on this page."]]
      ]
    },
    privacy: {
      title: "Privacy",
      kicker: "DATA AND PRIVACY",
      intro: "This page describes the data flows identifiable in the current Pornigo pre-launch application, including age and language preferences, device-local saved videos, catalogue requests, outbound source referrals, advertising measurements and administrator security controls.",
      notice: "This is not yet a complete Article 13 GDPR notice. Before commercial launch, Pornigo must publish the controller legal name and address, verified contact channel, purpose-by-purpose legal bases, processor and international-transfer details, and actual retention periods. Those facts are not guessed here.",
      contactKey: "privacyEmail",
      contactTitle: "Privacy enquiries",
      contactLabel: "Contact the privacy mailbox",
      sections: [
        ["No visitor accounts or public comments", ["The public site currently has no visitor account registration, profile system, public comment feed or visitor video-upload form. Pornigo's catalogue is populated from an external metadata source. The site does provide private accuracy votes, correction submissions and safety or rights reports."]],
        ["Feedback, privacy requests and advertising enquiries", ["When a visitor submits an accuracy vote or correction, Pornigo stores the video identifier, feedback category, vote or reason, optional details, country code and timestamps in its D1 database. Safety and rights notices may also include the exact Pornigo listing URL, original source URL, reporter name and email address. Privacy requests include the request type, explanation, name and reply email. Advertising enquiries include the business or brand, contact name and email, requested placement, target countries, proposed dates, website or creative URL and campaign details. These submissions are visible only to authorised administrators and are not displayed publicly. The system does not accept image or file attachments. A keyed HMAC digest of the connecting IP is used temporarily to enforce an eight-submission-per-24-hour limit; those rate-limit digests are removed after the 24-hour window. Resolved or rejected records are scheduled for deletion 365 days after their last update; new or under-review records remain until a decision is recorded."]],
        ["Age, language and saved-video preferences", ["When you confirm that you are an adult, the browser stores the self-declaration flag pornigo-age. The selected interface language is stored as pornigo-language. Saved video identifiers and limited public catalogue metadata are stored locally under pornigo-saved-videos-v1 so the Saved page can work without a visitor account. These browser-storage values remain on that device until cleared by the visitor or browser. They are not sent as a visitor profile to Pornigo's API. The age flag is not an age-verification credential."]],
        ["Technical request information and security", ["Requests pass through Cloudflare hosting, Worker and delivery infrastructure. Cloudflare may process the visitor IP address, requested URL, timestamps, browser/device headers and security signals to deliver and protect the service; its own log availability and retention depend on the Cloudflare services and account configuration and must be verified. Search terms and catalogue filters are sent by the Worker to the Perverzija DB API to retrieve matching metadata. The public application does not currently have visitor accounts or a user profile database."]],
        ["Catalogue images and external services", ["Cover images are requested from source-provider image hosts. The site also requests its web font from Google Fonts. Those third-party services may receive network information, including your IP address, when your browser requests their resources. When you open an external source or advertiser link, that destination processes the visit under its own privacy notice."]],
        ["Video-title translation", ["When a visitor selects a supported interface language, the public scene title and source-provided video description, along with limited public metadata names for performers and studios, may be sent from the Worker to Cloudflare Workers AI using its multilingual translation model. This request translates catalogue titles and source-provided descriptions; it does not include the visitor's IP address, account identity, saved-video list or locally stored category-interest history. The resulting translated text is cached in Pornigo's D1 database by scene, language and source-text version so the same title does not need to be translated again. The original source title remains unchanged in the catalogue record and is used for source attribution and links."]],
        ["Outbound source referral analytics", ["When a visitor chooses to continue from a Pornigo video detail page to an original source website, Pornigo records one outbound referral event. The event record contains the catalogue video identifier, source hostname, country code supplied by Cloudflare and timestamp. It does not contain a visitor name, email address, account identifier or raw IP address in the application event table. The D1 event history is scheduled for deletion after 365 days; a per-video cumulative referral counter is retained to support all-time popularity and administrator reporting while the listing statistics are maintained. Public Popularity may combine an explicitly source-reported view count, only where the provider supplies one, with Pornigo outbound referrals. The administrator's Video referral analytics reports actual Pornigo outbound clicks only, not the source-reported baseline."]],
        ["Advertising measurements", ["When a campaign is enabled, Pornigo records banner impressions and clicks, and pre-roll impressions, skips, completions and continuation. The D1 event record contains a campaign identifier, placement, event type, country code and timestamp. The application event record does not contain a visitor name, email address or visitor-account ID. Country targeting uses the country code made available to the Worker by Cloudflare; it is not based on a visitor profile. A banner image or video creative may be fetched directly from an advertiser-controlled HTTPS host, which can receive the visitor IP address and normal browser request data."]],
        ["Browser storage and administrator access", ["The public age prompt stores the value pornigo-age in local storage until the visitor clears it; it is not a verified age credential and is not sent to the catalogue API. The password-protected administrator area sets the __Host-pornigo-admin cookie with Secure, HttpOnly and SameSite=Strict attributes for an eight-hour session. Failed administrator login rate limiting uses a keyed HMAC digest of the connecting IP in D1 rather than storing the raw IP in that table. Those temporary digests are removed after the 24-hour security window by login-time and scheduled cleanup."]],
        ["Retention and your rights", ["The local age flag remains until cleared in your browser. The administrator session expires after eight hours. D1 advertising-event records are scheduled for deletion after 365 days. Resolved or rejected feedback and report records are scheduled for deletion 365 days after their last update; new or under-review reports remain until a decision is recorded. Temporary rate-limit digests are removed after 24 hours. Cloudflare infrastructure-log retention is separate from Pornigo's D1 retention and depends on the Cloudflare services and account configuration; its exact period must be confirmed before launch. Depending on applicable law, you may have rights to information, access, rectification, erasure, restriction, portability and objection. You may also complain to the Austrian Data Protection Authority (Datenschutzbehörde) where it is competent. The controller and a working privacy contact must be published before these requests can be handled reliably."]],
        ["Recipients and external services", ["The current application uses Cloudflare for Worker hosting, delivery and the D1 database; Perverzija DB as its external catalogue metadata source; Google Fonts for the Archivo font; third-party hosts for cover images; and independent source websites and advertisers when a visitor follows or loads their links or creatives. These providers act under their own privacy information and may process data in different countries. Before launch, the controller must verify each provider role, contract, location and any required transfer safeguards."]],
        ["Legal bases and purposes", ["The service needs a documented legal basis for each purpose, including delivering requested pages and catalogue searches, maintaining security and preventing abuse, operating the administrator area, and measuring advertising events. Non-essential cookies, tracking or behavioural advertising must not be introduced without the required prior consent and controls. The exact legal-basis mapping and any legitimate-interest assessment must be completed by the controller before commercial launch."]],
        ["Children and age assurance", ["Pornigo is intended only for adults. The current age gate is a local self-declaration and does not verify a person's age. It must not be represented as proof of age or as sufficient age assurance where stronger measures are required."]]
      ]
    },
    removal: {
      title: "Content Removal",
      kicker: "REPORT A LISTING",
      intro: "Use this page to notify Pornigo about a specific listing that may be illegal, non-consensual, exploitative, privacy-invasive, infringing or materially inaccurate. Pornigo is a metadata discovery index and does not host the underlying video files.",
      notice: "Use the secure form below to identify the exact Pornigo page and explain the concern. Do not send, download or re-upload suspected illegal sexual imagery as evidence. A Pornigo review can remove our listing or outbound link, but cannot delete a file hosted by another website. The form accepts text only and has no file-upload field.",
      contactKey: "removalEmail",
      contactTitle: "Removal and safety reports",
      contactLabel: "Prepare a removal request",
      sections: [
        ["Report categories and details", ["Select the closest reason: suspected illegal content; content involving a minor; non-consensual intimate imagery or sexual exploitation; trafficking or coercion; copyright or other intellectual-property infringement; privacy or personal-data concern; incorrect title, cover, performer or category; broken or misleading source link; or another specific issue. Include the exact Pornigo listing URL, the original source URL, and a sufficiently detailed explanation. For a rights claim, identify the right and explain your authority to act."]],
        ["Privacy and supporting information", ["Send only information reasonably needed to identify and assess the listing. Do not attach intimate images, copies of identity documents or other highly sensitive material in an initial email. If additional proof is genuinely required, an appropriate method can be discussed separately."]],
        ["Good-faith notice and review", ["Provide your name or organisation and a contact email so the report can be assessed and a decision communicated. By sending a notice, you should be able to confirm that you genuinely believe the information and allegations are accurate and complete. Pornigo will assess specific reports diligently and without arbitrary treatment, may request clarification, and may restrict or remove a listing where justified. A notice does not guarantee a particular outcome. Applicable statutory deadlines and response requirements prevail over any general estimate on this page."]],
        ["Decision, correction and appeal", ["Where the law requires it, Pornigo will provide a reason for a decision to restrict or remove a listing and information about available review or redress options. If you believe a decision is mistaken, reply to the decision notice with the listing URL and a concise explanation."]],
        ["Original source website", ["Because playback and video files are provided by third parties, you must also contact the original source website if your request concerns the underlying file. Removing a Pornigo listing does not remove a copy hosted elsewhere."]],
        ["Urgent safety concerns", ["For an immediate threat or suspected criminal content, contact the appropriate law-enforcement authority or competent reporting service. Do not download, repost or circulate the material as evidence."]]
      ]
    },
    advertise: {
      title: "Advertise with Us",
      kicker: "PARTNER WITH PORNIGO",
      intro: "Advertise to an adults-only discovery audience through clearly labelled placements across Pornigo. Campaigns are reviewed and configured manually by the site operator; there is no self-service advertiser account or automated ad-network integration at this stage.",
      notice: "The advertising programme is in pre-launch preparation. An enquiry is not an approval or booking. No audience-size, impression, click, conversion or revenue guarantee is made. Campaigns will not serve until a creative is reviewed and explicitly enabled.",
      contactKey: "advertiseEmail",
      contactTitle: "Advertising enquiries",
      contactLabel: "Contact the advertising team",
      sections: [
        ["Available placements", ["Site-wide top banner under the header; an in-feed banner between video cards; a banner in the video-detail sidebar; a banner above related videos; and a short pre-roll video shown before a visitor continues to an external source. All paid placements are labelled as advertising."]],
        ["Creative formats", ["Banner campaigns use a direct HTTPS image URL and an advertiser destination URL. Pre-roll campaigns use a direct HTTPS video-file URL and a destination URL; the skip threshold is configurable within the supported range. Creatives and destination links must be lawful, secure and suitable for an adults-only service."]],
        ["Targeting and reporting", ["Campaigns can be configured for selected country codes. The administrator dashboard reports available event counts such as impressions, clicks, pre-roll skips and completions for the supported placements. Reporting is not a promise of unique reach or conversion."]],
        ["Current technical limits", ["The current campaign manager supports direct banner and direct video-file creatives. VAST tags, third-party ad-network scripts and automated programmatic buying are not connected. Campaigns require manual configuration and activation by the site operator."]],
        ["Advertiser standards and restricted categories", ["Pornigo may reject, pause or remove ads that are illegal, deceptive, malware-bearing, infringing, exploitative, non-consensual or otherwise unsuitable. Creatives and landing pages must be lawful in each targeted country, respect age restrictions, and not contain material involving minors, coercion or trafficking. Advertisers are responsible for creative rights, claims, products, licences, landing pages and legal compliance. Pornigo may request proof of identity, business status or rights before approval."]],
        ["Disclosure and measurement", ["Each paid placement is labelled as advertising. Campaign reporting currently counts supported events and does not identify unique people or guarantee independent audience verification. Country selection is based on the country code available to the Worker, not a verified residence. Advertisers must not treat a campaign report as proof of a user's identity, interests or purchasing intent."]],
        ["Pricing, billing and campaign approval", ["Pricing, campaign dates, invoicing, payment terms, cancellation and any make-good arrangements must be agreed in writing before a campaign is activated. An enquiry or delivery of creative files does not create a booking. Do not send payment-card details or identity documents in an initial enquiry."]],
        ["How to enquire", ["Please include your brand or business name, the product or service category, preferred placement, target countries, campaign dates and a link to the proposed creative or landing page. Do not send payment details in an initial enquiry."]]
      ]
    }
  };

  function renderInfoPage(ctx, key, query = {}) {
    const page = pages[key];
    const article = h("article", { class: "legal-page" },
      h("div", { class: "legal-hero" },
        h("p", { class: "legal-kicker" }, page.kicker),
        h("h1", {}, page.title),
        h("p", { class: "legal-intro" }, page.intro),
        h("p", { class: "legal-updated" }, "Pre-launch information · Last updated 24 December 2026")
      ),
      h("aside", { class: "legal-note", role: "note" },
        h("strong", {}, "Important"),
        h("p", {}, page.notice)
      )
    );
    for (const [heading, paragraphs] of page.sections) {
      article.append(h("section", { class: "legal-section" },
        h("h2", {}, heading),
        ...paragraphs.map(paragraph => h("p", {}, paragraph))
      ));
    }
    if (key === "impressum") {
      const details = h("section", { class: "legal-contact impressum-details" },
        h("h2", {}, "Service provider"),
        h("dl", { class: "impressum-list" },
          h("dt", {}, "Legal name / company"),
          h("dd", {}, config.operatorName || "Not configured"),
          h("dt", {}, "Geographic business address"),
          h("dd", {}, config.operatorAddress || "Not configured"),
          h("dt", {}, "Email"),
          h("dd", {}, config.operatorEmail || "Not configured"),
          h("dt", {}, "Telephone (where provided)"),
          h("dd", {}, config.operatorPhone || "Not configured")
        )
      );
      article.append(details);
    }
    const email = config[page.contactKey] || "";
    const contactBody = key === "removal"
      ? "Reporter name or organisation: [name]\nContact email: [email]\nExact Pornigo listing URL: " + (query.video && /^[0-9]{1,12}$/.test(String(query.video)) ? location.origin + "/video/" + query.video : "[paste the exact Pornigo listing URL]") + "\nOriginal source URL: [paste the original source URL]\nReport category: [choose the closest category]\nDetailed reason: [explain why the listing is unlawful or inaccurate]\nGood-faith statement: I believe in good faith that the information and allegations in this notice are accurate and complete.\n"
      : key === "advertise"
        ? "Brand or business: [name]\nProduct or service category: [category]\nPreferred placement: [placement]\nTarget countries: [countries]\nCampaign dates: [dates]\nCreative or landing-page URL: [URL]\n"
        : "Please describe your enquiry.\n";
    const subject = key === "removal" ? "Pornigo content removal request"
      : key === "advertise" ? "Pornigo advertising enquiry"
        : key === "privacy" ? "Pornigo privacy enquiry" : "Pornigo enquiry";
    if (key === "removal") {
      const reportSection = h("section", { class: "legal-contact report-contact" }, h("h2", {}, "Submit a confidential report"));
      const form = h("form", { class: "report-form" });
      const videoId = query.video && /^[0-9]{1,12}$/.test(String(query.video)) ? String(query.video) : "";
      const listingUrl = h("input", { name: "listing_url", type: "url", required: true, maxlength: "2048",
        value: videoId ? location.origin + "/video/" + videoId : "", placeholder: "https://your-pornigo-domain/video/123" });
      const sourceUrl = h("input", { name: "source_url", type: "url", maxlength: "2048", placeholder: "https://original-source.example/video/..." });
      const reason = h("select", { name: "reason", required: true },
        h("option", { value: "" }, "Choose a report reason"),
        h("option", { value: "illegal_content" }, "Suspected illegal content"),
        h("option", { value: "underage" }, "Suspected content involving a minor"),
        h("option", { value: "nonconsensual" }, "Non-consensual intimate imagery or activity"),
        h("option", { value: "exploitation" }, "Coercion, trafficking or exploitation"),
        h("option", { value: "copyright" }, "Copyright or other intellectual-property rights"),
        h("option", { value: "privacy" }, "Privacy or personal-data concern"),
        h("option", { value: "wrong_source" }, "Wrong, misleading or broken source link"),
        h("option", { value: "other" }, "Other concern")
      );
      const reporterName = h("input", { name: "reporter_name", type: "text", maxlength: "100", placeholder: "Your name or organisation" });
      const reporterEmail = h("input", { name: "reporter_email", type: "email", maxlength: "254", placeholder: "you@example.com" });
      const details = h("textarea", { name: "details", rows: "5", maxlength: "1000", required: true, placeholder: "Explain the concern and identify the specific material (20–1,000 characters)." });
      const goodFaith = h("input", { name: "good_faith", type: "checkbox", required: true });
      const status = h("p", { class: "legal-contact-status", role: "status", "aria-live": "polite" });
      const contactRule = h("p", { class: "report-help" }, "For most notices, provide your name and contact email so we can assess the notice and communicate a decision. For reports concerning suspected child sexual abuse or exploitation, contact details may be omitted. Do not upload or email illegal imagery.");
      const updateContactRequirements = () => {
        const childReport = reason.value === "underage";
        reporterName.required = !childReport;
        reporterEmail.required = !childReport;
        contactRule.textContent = childReport
          ? "For this serious safety category, you may leave your name and email blank. Do not download, attach or forward suspected illegal imagery."
          : "For most notices, provide your name and contact email so we can assess the notice and communicate a decision. Do not upload or email illegal imagery.";
      };
      reason.addEventListener("change", updateContactRequirements);
      form.append(
        h("label", {}, "Exact Pornigo video page URL *", listingUrl),
        h("label", {}, "Original source URL (optional)", sourceUrl),
        h("label", {}, "Report category *", reason),
        h("div", { class: "report-two-col" },
          h("label", {}, "Name or organisation", reporterName),
          h("label", {}, "Contact email", reporterEmail)
        ),
        h("label", {}, "Details *", details),
        contactRule,
        h("label", { class: "report-good-faith" }, goodFaith, " I believe in good faith that the information and allegations in this notice are accurate and complete."),
        h("p", { class: "report-help" }, "This report is sent privately to authorised Pornigo administrators. It is not published as a comment. No files or images can be attached."),
        h("button", { type: "submit" }, "Submit report"),
        status
      );
      form.addEventListener("submit", async event => {
        event.preventDefault();
        if (!reporterName.checkValidity() || !reporterEmail.checkValidity()) { reporterName.reportValidity(); reporterEmail.reportValidity(); return; }
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        status.textContent = "Submitting securely…";
        try {
          await sendListingFeedback({
            feedback_type: "safety",
            video_id: videoId,
            listing_url: listingUrl.value,
            source_url: sourceUrl.value,
            reason: reason.value,
            reporter_name: reporterName.value,
            reporter_email: reporterEmail.value,
            details: details.value,
            good_faith: goodFaith.checked
          });
          form.reset();
          if (videoId) listingUrl.value = location.origin + "/video/" + videoId;
          updateContactRequirements();
          status.textContent = "Your report has been received privately. Thank you.";
        } catch (error) {
          status.textContent = error.message;
        } finally { submit.disabled = false; }
      });
      reportSection.append(form);
      if (email) reportSection.append(h("p", { class: "legal-contact-pending" }, "Alternative email: ", h("a", { href: "mailto:" + email + "?subject=" + encodeURIComponent(subject) }, email)));
      article.append(reportSection);
    } else if (key === "privacy") {
      const section = h("section", { class: "legal-contact request-contact" }, h("h2", {}, "Submit a privacy request"));
      const form = h("form", { class: "report-form" });
      const name = h("input", { name: "reporter_name", type: "text", maxlength: "100", required: true, placeholder: "Your name" });
      const address = h("input", { name: "reporter_email", type: "email", maxlength: "254", required: true, placeholder: "you@example.com" });
      const type = h("select", { name: "reason", required: true },
        h("option", { value: "" }, "Choose a request type"),
        h("option", { value: "access" }, "Access my personal data"),
        h("option", { value: "rectification" }, "Correct inaccurate data"),
        h("option", { value: "erasure" }, "Request erasure"),
        h("option", { value: "restriction" }, "Restrict processing"),
        h("option", { value: "portability" }, "Data portability"),
        h("option", { value: "objection" }, "Object to processing"),
        h("option", { value: "other" }, "Other privacy question")
      );
      const details = h("textarea", { name: "details", rows: "4", maxlength: "1000", required: true, placeholder: "Explain your request (20–1,000 characters)." });
      const status = h("p", { class: "legal-contact-status", role: "status", "aria-live": "polite" });
      form.append(
        h("label", {}, "Name *", name),
        h("label", {}, "Reply email *", address),
        h("label", {}, "Request type *", type),
        h("label", {}, "Details *", details),
        h("p", { class: "report-help" }, "Please provide only information needed to identify and assess your request. Do not include passwords, identity-document numbers, health details or intimate material. We may contact you separately if proportionate identity verification is legally necessary."),
        h("button", { type: "submit" }, "Submit privacy request"),
        status
      );
      form.addEventListener("submit", async event => {
        event.preventDefault();
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        status.textContent = "Submitting securely…";
        try {
          await sendListingFeedback({ feedback_type: "privacy", reason: type.value, reporter_name: name.value, reporter_email: address.value, details: details.value });
          form.reset();
          status.textContent = "Your privacy request has been received privately. The operator must review and respond through the contact address you supplied.";
        } catch (error) { status.textContent = error.message; }
        finally { submit.disabled = false; }
      });
      section.append(form);
      if (email) section.append(h("p", { class: "legal-contact-pending" }, "Alternative email: ", h("a", { href: "mailto:" + email + "?subject=" + encodeURIComponent(subject) }, email)));
      article.append(section);
    } else if (key === "advertise") {
      const section = h("section", { class: "legal-contact advertiser-contact" }, h("h2", {}, "Request an advertising proposal"));
      const form = h("form", { class: "report-form" });
      const company = h("input", { name: "company", type: "text", maxlength: "100", required: true, placeholder: "Company or brand name" });
      const name = h("input", { name: "reporter_name", type: "text", maxlength: "100", required: true, placeholder: "Contact person" });
      const address = h("input", { name: "reporter_email", type: "email", maxlength: "254", required: true, placeholder: "Business email" });
      const website = h("input", { name: "source_url", type: "url", maxlength: "2048", placeholder: "https://your-company.example" });
      const placement = h("select", { name: "placement", required: true },
        h("option", { value: "" }, "Choose a preferred placement"),
        h("option", { value: "home_top" }, "Site-wide top banner under the header"),
        h("option", { value: "feed_inline" }, "Between video cards"),
        h("option", { value: "detail_sidebar" }, "Video detail sidebar"),
        h("option", { value: "detail_related" }, "Above related videos"),
        h("option", { value: "preroll" }, "Pre-roll video"),
        h("option", { value: "not_sure" }, "Not sure yet")
      );
      const countries = h("input", { name: "countries", type: "text", maxlength: "120", placeholder: "Target countries (e.g. AT, DE, US)" });
      const dates = h("input", { name: "dates", type: "text", maxlength: "100", placeholder: "Preferred campaign dates" });
      const creative = h("input", { name: "creative", type: "url", maxlength: "2048", placeholder: "https://your-company.example/landing-page" });
      const details = h("textarea", { name: "details", rows: "4", maxlength: "800", required: true, placeholder: "Describe your product or service and campaign goals (20–800 characters)." });
      const status = h("p", { class: "legal-contact-status", role: "status", "aria-live": "polite" });
      form.append(
        h("label", {}, "Company / brand *", company),
        h("label", {}, "Contact person *", name),
        h("label", {}, "Business email *", address),
        h("label", {}, "Company website (optional)", website),
        h("label", {}, "Preferred placement *", placement),
        h("div", { class: "report-two-col" },
          h("label", {}, "Target countries", countries),
          h("label", {}, "Campaign dates", dates)
        ),
        h("label", {}, "Creative or landing-page URL (optional)", creative),
        h("label", {}, "Campaign details *", details),
        h("p", { class: "report-help" }, "Submitting an enquiry does not book or activate a campaign. Do not send payment-card details, passwords or identity documents."),
        h("button", { type: "submit" }, "Send advertising enquiry"),
        status
      );
      form.addEventListener("submit", async event => {
        event.preventDefault();
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        status.textContent = "Submitting securely…";
        const message = [
          "Company / brand: " + company.value,
          "Company website: " + (website.value || "Not supplied"),
          "Preferred placement: " + placement.value,
          "Target countries: " + (countries.value || "Not specified"),
          "Campaign dates: " + (dates.value || "Not specified"),
          "Creative / landing-page: " + (creative.value || "Not supplied"),
          "Campaign details: " + details.value
        ].join("\n");
        try {
          await sendListingFeedback({ feedback_type: "advertiser", reporter_name: name.value, reporter_email: address.value, source_url: creative.value || website.value, details: message });
          form.reset();
          status.textContent = "Your advertising enquiry has been received privately. This is not a booking or campaign approval.";
        } catch (error) { status.textContent = error.message; }
        finally { submit.disabled = false; }
      });
      section.append(form);
      if (email) section.append(h("p", { class: "legal-contact-pending" }, "Alternative email: ", h("a", { href: "mailto:" + email + "?subject=" + encodeURIComponent(subject) }, email)));
      article.append(section);
    } else {
      article.append(h("section", { class: "legal-contact" },
        h("h2", {}, page.contactTitle),
        email
          ? h("a", { class: "legal-contact-link", href: "mailto:" + email + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(contactBody) }, page.contactLabel + " · " + email)
          : h("p", { class: "legal-contact-pending" }, "A dedicated public contact address has not been configured yet. This contact channel will be published before requests or campaign enquiries are accepted.")
      ));
    }
    if (key === "privacy") {
      article.append(h("p", { class: "legal-regulator-link" },
        "You may also contact the Austrian Data Protection Authority: ",
        h("a", { href: "https://dsb.gv.at/", target: "_blank", rel: "noopener noreferrer" }, "Datenschutzbehörde (DSB)")
      ));
    }
    ctx.view.append(article);
  }

  async function route(restoreScrollY = null) {
    if (routeController) routeController.abort();
    clearTimeout(suggestionTimer);
    if (suggestionController) suggestionController.abort();
    suggestionController = null;
    routeController = new AbortController();
    const ctx = { version: ++routeVersion, signal: routeController.signal, view: h("div") };
    ctx.restoreScroll = () => {
      if (restoreScrollY == null || ctx.scrollRestoreScheduled) return;
      ctx.scrollRestoreScheduled = true;
      const targetY = Math.max(0, Number(restoreScrollY) || 0);
      pendingScrollRestoreY = targetY;
      const restore = async () => {
        if (!current(ctx)) return;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        try { await document.fonts?.ready; } catch {}
        if (!current(ctx)) return;
        // Wait for images that affect the restored viewport. Lazy images outside
        // this area must not block navigation.
        const relevantImages = [...root.querySelectorAll("img")].filter(img => {
          const rect = img.getBoundingClientRect();
          const absoluteTop = rect.top + window.scrollY;
          return absoluteTop < targetY + window.innerHeight * 1.5
            && absoluteTop + Math.max(rect.height, 180) > targetY - window.innerHeight * 0.5;
        });
        await Promise.all(relevantImages.map(img => {
          if (img.complete) return img.decode?.().catch(() => {}) || Promise.resolve();
          return new Promise(resolve => {
            img.addEventListener("load", resolve, { once: true });
            img.addEventListener("error", resolve, { once: true });
            setTimeout(resolve, 1200);
          });
        }));
        if (!current(ctx)) return;
        // The category list is rebuilt asynchronously; repeat restoration while
        // its height/images settle so late card insertion cannot pull the user
        // back to the top or leave them at an intermediate position.
        let previousHeight = -1;
        let stableFrames = 0;
        for (let attempt = 0; attempt < 18; attempt++) {
          if (!current(ctx)) return;
          window.scrollTo(0, targetY);
          await new Promise(resolve => setTimeout(resolve, 100));
          const height = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
          stableFrames = height === previousHeight ? stableFrames + 1 : 0;
          previousHeight = height;
          if (stableFrames >= 3 && height >= targetY + window.innerHeight * 0.8) break;
        }
        if (current(ctx)) window.scrollTo(0, targetY);
        pendingScrollRestoreY = null;
      };
      restore().catch(() => { pendingScrollRestoreY = null; });
    };
    root.replaceChildren(ctx.view);
    ctx.view.append(adSlot("home_top", ctx));
    document.getElementById("sug").replaceChildren();
    document.title = "Pornigo";
    window.scrollTo(0, 0);
    const [, page, arg] = location.pathname.split("/");
    const homeNav = document.getElementById("home-nav");
    if (homeNav) homeNav.hidden = Boolean(page);
    const query = Object.fromEntries(new URLSearchParams(location.search));
    const fail = error => { if (current(ctx) && error.name !== "AbortError") ctx.view.append(h("p", { class: "mu" }, error.message)); };

    try {
      if (!page) {
        ctx.view.append(
          h("section", { class: "hero" },
            h("div", { class: "hero-kicker" }, "PORNIGO / GLOBAL SCENE INDEX"),
            h("h1", {}, tr("heroTitle")),
            h("p", {}, tr("heroCopy")),
            h("div", { class: "hero-tags" },
              h("a", { href: "/new" }, tr("latest")),
              h("a", { href: "/studios" }, tr("studios")),
              h("a", { href: "/performers" }, tr("performers"))
            )
          ),
          ...(() => { const personal = personalizedCategorySection(ctx); return personal ? [personal] : []; })(),
          section(ctx, tr("recentTitle"), "/catalogue/videos", { sort: "newest", per_page: 8 }, null, "/new"),
          section(ctx, tr("trendingTitle"), "/videos/trending", { period:"7d", per_page:8 }, null, "/trending"),
          section(ctx, tr("mostClickedTitle"), "/videos/most-clicked", { per_page:8 }, (data, el) => { if (!(data.results || []).length) el.remove(); }, "/most-clicked"),
          section(ctx, tr("studioTitle"), "/catalogue/videos", { sort: "-release_date", per_page: 8 }, null, "/search?sort=-release_date"),
          section(ctx, tr("moviesTitle"), "/catalogue/videos", { kind: "movie", sort: "-release_date", per_page: 8 }, null, "/search?kind=movie&sort=-release_date"));
      } else if (page === "trending") {
        await renderDiscoveryPage(ctx, tr("trendingTitle"), "/videos/trending", tr("trendingCopy"), tr("noClicks"));
      } else if (page === "most-clicked") {
        await renderDiscoveryPage(ctx, tr("mostClickedTitle"), "/videos/most-clicked", tr("mostClickedCopy"), tr("noClicks"));
      } else if (page === "saved") {
        renderSavedPage(ctx);
      } else if (page === "new") {
        searchPage(ctx, { sort: "newest", ...query }, {}, "New Videos", "/catalogue/videos");
      } else if (page === "search") searchPage(ctx, query, {}, null, "/catalogue/videos");
      else if (["category", "tag", "studio", "performer"].includes(page) && arg) {
        if (page === "category") {
          searchPage(ctx, query, {}, arg.replace(/-/g, " "), "/catalogue/categories/" + arg + "/videos");
        } else if (page === "tag") {
          searchPage(ctx, query, {}, arg.replace(/-/g, " "), "/catalogue/tags/" + arg + "/videos");
        } else {
          const key = page === "studio" ? "studios" : "performers";
          searchPage(ctx, query, { [key]: arg }, arg.replace(/-/g, " "), "/search");
        }
        if (page === "performer") performerProfile(ctx, arg);
      } else if (["categories", "tags", "performers", "studios"].includes(page)) {
        await taxonomyPage(ctx, page, query);
      } else if (page === "video" && arg) await videoPage(ctx, arg, query);
      else if (page === "stores") await storesPage(ctx);
      else if (pages[page]) renderInfoPage(ctx, page, query);
      else ctx.view.append(h("h1", {}, "Page not found"));
      if (current(ctx)) {
        if (!ctx.deferScrollRestore) ctx.restoreScroll?.();
        const heading = ctx.view.querySelector("h1,h2");
        if (heading) document.title = `${heading.textContent} | Pornigo`;
      }
    } catch (error) { fail(error); }
  }

  function go(url) {
    const target = new URL(url, location.href);
    if (target.origin !== location.origin) return;
    const state = { ...(history.state || {}) };
    skipSearchGuardBlur = true;
    const searchInput = document.querySelector("#sf input");
    if (document.activeElement === searchInput) {
      skipSearchGuardBlur = true;
      searchInput.blur();
    }
    delete state.searchFocusGuard;
    searchFocusGuardActive = false;
    history.replaceState({ ...state, scrollY: window.scrollY }, "", location.href);
    pendingScrollRestoreY = null;
    history.pushState({ pornigoRoute: true, scrollY: 0 }, "", target.pathname + target.search + target.hash);
    route();
  }
  addEventListener("popstate", event => {
    if (suppressSearchPopstate) { suppressSearchPopstate = false; return; }
    if (searchFocusGuardActive) {
      searchFocusGuardActive = false;
      const input = document.querySelector("#sf input");
      if (document.activeElement === input) input.blur();
      clearTimeout(suggestionTimer);
      if (suggestionController) suggestionController.abort();
      suggestionController = null;
      document.getElementById("sug")?.replaceChildren();
      return;
    }
    const targetY = Number.isFinite(event.state?.scrollY) ? event.state.scrollY : 0;
    const searchInput = document.querySelector("#sf input");
    if (searchInput && !event.state?.searchFocusGuard) searchInput.value = "";
    document.getElementById("sug")?.replaceChildren();
    pendingScrollRestoreY = targetY;
    route(targetY);
  });
  document.addEventListener("pointerdown", event => {
    const link = event.target.closest("a[href]");
    if (link && link.origin === location.origin && document.activeElement === document.querySelector("#sf input")) {
      skipSearchGuardBlur = true;
    }
  }, true);
  addEventListener("click", event => {
    const link = event.target.closest("a");
    if (link && !link.target && link.origin === location.origin && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault(); go(link.href);
    }
  });
  document.getElementById("sf").onsubmit = event => {
    event.preventDefault();
    const input = document.querySelector("#sf input");
    const query = input.value.trim();
    clearTimeout(suggestionTimer);
    if (suggestionController) suggestionController.abort();
    suggestionController = null;
    document.getElementById("sug")?.replaceChildren();
    skipSearchGuardBlur = true;
    input.blur();
    go(query ? `/search?${new URLSearchParams({ query })}` : "/search");
  };

  const gate = document.getElementById("gate");
  const languageSelect = document.getElementById("language-select");
  if (languageSelect) {
    languageSelect.value = currentLanguage;
    languageSelect.addEventListener("change", () => {
      currentLanguage = LANGUAGES.includes(languageSelect.value) ? languageSelect.value : "en";
      languageWasChosen = true;
      try { localStorage.setItem("pornigo-language", currentLanguage); } catch {}
      applyShellLanguage();
      route();
    });
  }
  applyShellLanguage();
  detectVisitorLanguage();
  updateSavedCount();
  const start = () => { gate.hidden = true; route(); };
  let ageConfirmed = false;
  try { ageConfirmed = localStorage.getItem("pornigo-age") === "1"; } catch {}
  if (ageConfirmed) start(); else gate.hidden = false;
  document.getElementById("enter").onclick = () => { try { localStorage.setItem("pornigo-age", "1"); } catch {} start(); };

  document.querySelector("#sf input").onfocus = () => {
    if (searchFocusGuardActive) return;
    searchFocusGuardActive = true;
    searchViewportBaseline = window.visualViewport?.height || window.innerHeight;
    searchKeyboardWasOpen = false;
    history.pushState({ ...(history.state || {}), searchFocusGuard: true }, "", location.href);
  };
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", () => {
      const input = document.querySelector("#sf input");
      if (!input || !searchFocusGuardActive) return;
      const height = window.visualViewport.height;
      if (searchViewportBaseline == null) searchViewportBaseline = Math.max(height, window.innerHeight);
      if (height < searchViewportBaseline * 0.78) {
        searchKeyboardWasOpen = true;
      } else if (searchKeyboardWasOpen && height > searchViewportBaseline * 0.9) {
        searchKeyboardWasOpen = false;
        searchViewportBaseline = null;
        if (document.activeElement === input) input.blur();
      }
    });
  }
  document.querySelector("#sf input").onblur = () => {
    if (skipSearchGuardBlur) { skipSearchGuardBlur = false; searchViewportBaseline = null; searchKeyboardWasOpen = false; return; }
    searchViewportBaseline = null;
    searchKeyboardWasOpen = false;
    clearTimeout(suggestionTimer);
    if (suggestionController) suggestionController.abort();
    suggestionController = null;
    document.getElementById("sug")?.replaceChildren();
    if (searchFocusGuardActive && history.state?.searchFocusGuard) {
      searchFocusGuardActive = false;
      suppressSearchPopstate = true;
      history.back();
    }
  };
  document.querySelector("#sf input").onkeydown = event => {
    if (event.key === "Escape") {
      clearTimeout(suggestionTimer);
      if (suggestionController) suggestionController.abort();
      document.getElementById("sug")?.replaceChildren();
      event.currentTarget.blur();
    }
  };
  document.querySelector("#sf input").oninput = event => {
    clearTimeout(suggestionTimer);
    if (suggestionController) suggestionController.abort();
    const value = event.target.value.trim();
    const box = document.getElementById("sug");
    if (value.length < 2) { box.replaceChildren(); return; }
    suggestionTimer = setTimeout(async () => {
      const controller = new AbortController();
      suggestionController = controller;
      try {
        const data = await api("/suggest", { q: value }, controller.signal);
        if (controller.signal.aborted || event.target.value.trim() !== value) return;
        const kinds = { performers: "performer", categories: "category", tags: "tag" };
        const normalize = text => String(text || "").normalize("NFKC").toLocaleLowerCase().trim();
        const needle = normalize(value);
        const items = Object.entries(kinds).flatMap(([key, page]) => (data[key] || data.results?.[key] || [])
          .filter(item => normalize(item.name).includes(needle) || normalize(item.slug).includes(needle))
          .slice(0, 6)
          .map(item => h("a", { href: `/${page}/${item.slug}` }, `${item.name} (${page})`)));
        box.replaceChildren(...items);
        if (!items.length) box.replaceChildren(h("p", { class: "mu suggestion-empty" }, "No matching tags or performers."));
      } catch (error) {
        if (error.name !== "AbortError") box.replaceChildren();
      }
    }, 250);
  };
})();
