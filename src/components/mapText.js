// Testi comuni alle mappe di Luoghi e Nidi/scuole: origine «Da un indirizzo», posizione automatica, attribuzione. IT, RU, EN (parità in tests/mapkit.test.js).
export const MAP_TEXT = {
  it: {
    fromAddr: 'Da un indirizzo', fromAddrSet: (l) => `Da: ${l}`, addrLabel: 'Indirizzo o luogo', addrHint: 'Via e numero, città', addrSearch: 'Cerca', addrSearching: 'Cerco…',
    addrPriv: 'L\'indirizzo che scrivi viene inviato a OpenStreetMap (Nominatim) per trovarlo sulla mappa; la tua posizione GPS no.',
    addrPick: 'Scegli il punto giusto:', addrNone: 'Nessun risultato: prova ad aggiungere il comune.', addrErr: 'Ricerca non riuscita: controlla la rete e riprova.', addrShort: 'Scrivi almeno 3 caratteri.',
    addrAttr: 'Ricerca indirizzi: © OpenStreetMap contributors (Nominatim)',
    geoAsk: 'Cerco la tua posizione per centrare la mappa…', geoFail: 'Posizione non disponibile: mappa centrata sul comune.',
    pType: 'Tipo', pDist: 'Distanza', pAge: 'Età', pHours: 'Orari (da OpenStreetMap)', pWheel: 'Carrozzina', pSite: 'Sito', pAddress: 'Indirizzo', pGest: 'Gestione', pMapsOpen: 'Apri su Google Maps', pNoName: 'senza nome',
    legend: 'Legenda', clusterAria: 'Gruppo di luoghi'
  },
  ru: {
    fromAddr: 'От адреса', fromAddrSet: (l) => `От: ${l}`, addrLabel: 'Адрес или место', addrHint: 'Улица и номер, город', addrSearch: 'Найти', addrSearching: 'Ищу…',
    addrPriv: 'Введённый адрес отправляется в OpenStreetMap (Nominatim), чтобы найти его на карте; ваше положение GPS не отправляется.',
    addrPick: 'Выберите нужную точку:', addrNone: 'Ничего не найдено: добавьте название города.', addrErr: 'Поиск не удался: проверьте сеть и повторите.', addrShort: 'Введите не менее 3 символов.',
    addrAttr: 'Поиск адресов: © OpenStreetMap contributors (Nominatim)',
    geoAsk: 'Определяю ваше местоположение, чтобы центрировать карту…', geoFail: 'Местоположение недоступно: карта центрирована на коммуне.',
    pType: 'Тип', pDist: 'Расстояние', pAge: 'Возраст', pHours: 'Часы работы (из OpenStreetMap)', pWheel: 'Инвалидная коляска', pSite: 'Сайт', pAddress: 'Адрес', pGest: 'Управление', pMapsOpen: 'Открыть в Google Maps', pNoName: 'без названия',
    legend: 'Обозначения', clusterAria: 'Группа мест'
  },
  en: {
    fromAddr: 'From an address', fromAddrSet: (l) => `From: ${l}`, addrLabel: 'Address or place', addrHint: 'Street and number, city', addrSearch: 'Search', addrSearching: 'Searching…',
    addrPriv: 'The address you type is sent to OpenStreetMap (Nominatim) to find it on the map; your GPS location is not.',
    addrPick: 'Pick the right point:', addrNone: 'No results: try adding the city.', addrErr: 'Search failed: check your connection and try again.', addrShort: 'Type at least 3 characters.',
    addrAttr: 'Address search: © OpenStreetMap contributors (Nominatim)',
    geoAsk: 'Finding your location to center the map…', geoFail: 'Location not available: map centered on the municipality.',
    pType: 'Type', pDist: 'Distance', pAge: 'Age', pHours: 'Opening hours (from OpenStreetMap)', pWheel: 'Wheelchair', pSite: 'Website', pAddress: 'Address', pGest: 'Management', pMapsOpen: 'Open in Google Maps', pNoName: 'unnamed',
    legend: 'Legend', clusterAria: 'Group of places'
  }
};
