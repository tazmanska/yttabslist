# Lista zakładek z filmami

Rozszerzenie do Chrome. Po kliknięciu ikony pokazuje otwarte zakładki z filmami YouTube ze wszystkich okien:

- miniaturkę, tytuł, kanał i długość każdego filmu,
- kliknięcie w tytuł przenosi do zakładki,
- przycisk × zamyka zakładkę,
- listę można sortować po tytule lub długości, a ponowne kliknięcie odwraca kolejność,
- u góry widać łączny czas wszystkich filmów.

Obsługiwane są zwykłe filmy, Shorts, transmisje i YouTube Music. Transmisje na żywo nie wliczają się do sumy. Film otwarty w dwóch zakładkach liczy się dwa razy.

## Instalacja

1. Otwórz `chrome://extensions`.
2. Włącz **Tryb dewelopera** (prawy górny róg).
3. Kliknij **Załaduj rozpakowane** i wskaż ten folder.
4. Przypnij rozszerzenie: ikona puzzla na pasku, potem pinezka.

Po zmianie plików kliknij ikonę odświeżania na karcie rozszerzenia.

## Skąd są długość i nazwa kanału

Z odtwarzacza w otwartej zakładce. Jeśli zakładka jest uśpiona, rozszerzenie pobiera stronę filmu z youtube.com, bez budzenia zakładki. Długości i nazwy kanałów otwartych filmów są zapamiętywane lokalnie w przeglądarce. Miniaturki pochodzą z i.ytimg.com, serwera obrazów YouTube. Nic nie jest wysyłane poza YouTube. Przy pierwszym otwarciu rozszerzenie prosi o zgodę na odczyt tych danych. Szczegóły są w [polityce prywatności](PRIVACY.md).
