// nobelig: birth years of Ig Nobel winners, for "X år vid priset".
// From Wikidata (CC0), looked up by name and checked by hand: only people
// whose Wikidata description matches the winner are kept, and prizes given
// after the winner's death are left out. A winner not listed shows no age.
// IG_LAND: citizenship from Wikidata (P27), today's names, at most two.

export const IG_BORN = {
  "Robert Klark Graham": 1906, "Erich von Däniken": 1935, "Michael Milken": 1946, "Jacques Benveniste": 1935,
  "Dan Quayle": 1947, "Edward Teller": 1908, "Cecil Jacobson": 1936, "Ron Popeil": 1935, "Daryl Gates": 1926,
  "Robert W. Faid": 1929, "David M. Jacobs": 1942, "Ravi Batra": 1943, "John E. Mack": 1929, "Bob Glasgow": 1942,
  "John Hagelin": 1954, "Nick Leeson": 1967, "Chonosuke Okamura": 1901, "Robert J. Genco": 1938,
  "Akihiro Yokoi": 1955, "Sanford Wallace": 1968, "Harald Moi": 1942, "Richard C. Hoagland": 1945, "Aki Maita": 1967,
  "John Bockris": 1923, "Richard Seed": 1928, "Harold Hillman": 1930, "Troy Hurtubise": 1963, "Paul Bosland": 1953,
  "Deepak Chopra": 1946, "Arvid Vatle": 1938, "Len Fisher": 1942, "Donatella Marazziti": 1956, "Richard Wassersug": 1946,
  "Sun Myung Moon": 1920, "Andre Geim": 1958, "Wojciech Kopczuk": 1972, "Justin Kruger": 1965, "David Dunning": 1960,
  "Joel Slemrod": 1951, "Viliumas Malinauskas": 1942, "Lawrence W. Sherman": 1949,
  "Theodore Gray": 1964, "Karl Kruszelnicki": 1948, "Chris McManus": 1951, "Keita Sato": 1957, "Arnd Leike": 1960,
  "Stefano Ghirlanda": 1972, "John Trinkaus": 1925, "Eleanor Maguire": 1970, "Lal Bihari": 1955,
  "Gian Vittorio Caprara": 1944, "Daniel Simons": 1969, "Christopher Chabris": 1966, "Edward Cussler": 1940,
  "Yoshiro Nakamatsu": 1928, "John Mainstone": 1935, "Bart Knols": 1965, "Francis M. Fesmire": 1959,
  "Sébastien Neukirch": 1973, "Glenda Browne": 1959, "Dan Meyer": 1957, "Brian Wansink": 1960, "Toshiyuki Nakagaki": 1963,
  "Geoffrey Miller": 1965, "Dan Ariely": 1967, "Charles Spence": 1969, "Fumiaki Taguchi": 1937, "Gideon Gono": 1959,
  "Peter Rowlinson": 1944, "Ilja van Beest": 1972, "Arturas Zuokas": 1968, "Karl Halvor Teigen": 1941, "John Senders": 1920,
  "Frans de Waal": 1948, "Raymond Goldstein": 1961, "Marie Dacke": 1973, "Vlastimil Hart": 1981, "Kiyoshi Mabuchi": 1950,
  "Jaroslav Flegr": 1958, "Bruno Grossi": 1977, "Mark Dingemanse": 1983, "Elisabeth Oberzaucher": 1974, "Karl Grammer": 1950,
  "Justin Schmidt": 1947, "Thomas Thwaites": 1980, "Fredrik Sjöberg": 1958, "Milo Puhan": 1975, "James Heathcote": 1974,
  "Jean-Pierre Royet": 1951, "Marisa López-Teijón": 1960, "Akira Horiuchi": 1961, "Karen Pryor": 1932, "Fritz Strack": 1950,
  "Metin Eren": 1982, "Jan Zalasiewicz": 1954, "Homei Miyashita": 1976, "Ilona Croy": 1981,
  // added: winners linked from Wikipedia's list of Ig Nobel winners (Wikidata), and
  // Bower and Chorley from their ages in 1991 (67 and 62, NZ Herald)
  "David Chorley": 1929, "Doug Bower": 1924, "Lee Kuan Yew": 1923, "Bijan Pakzad": 1940,
  "Don Featherstone": 1936, "George Goble": 1952, "Jacques Chirac": 1932, "Robert Matthews": 1959,
  "Michael Berry": 1941, "C. W. Moeliker": 1960, "Daisuke Inoue": 1940, "Michael Turvey": 1942,
  "Ivan Schwab": 1948, "L. Mahadevan": 1965, "John Perry": 1943, "Joseph Keller": 1923,
  "David Hu": 1979, "Charles Foster": 1962
};

export const IG_LAND = {
  "Robert Klark Graham": "USA", "Erich von Däniken": "Schweiz", "Michael Milken": "USA", "Jacques Benveniste": "Frankrike",
  "Dan Quayle": "USA", "Edward Teller": "Ungern/USA", "Cecil Jacobson": "USA", "Ron Popeil": "USA",
  "Daryl Gates": "USA", "Robert W. Faid": "USA", "David M. Jacobs": "USA", "Ravi Batra": "USA",
  "John E. Mack": "USA", "Bob Glasgow": "USA", "John Hagelin": "USA", "Nick Leeson": "Storbritannien",
  "Chonosuke Okamura": "Japan", "Robert J. Genco": "USA", "Akihiro Yokoi": "Japan", "Sanford Wallace": "USA",
  "Harald Moi": "Norge", "Richard C. Hoagland": "USA", "Aki Maita": "Japan", "Harold Hillman": "Storbritannien",
  "Paul Bosland": "USA", "Deepak Chopra": "Indien/USA", "Arvid Vatle": "Norge", "Donatella Marazziti": "Italien",
  "Richard Wassersug": "Kanada", "Sun Myung Moon": "Sydkorea", "Andre Geim": "Nederländerna/Storbritannien", "Wojciech Kopczuk": "Polen",
  "Justin Kruger": "USA", "David Dunning": "USA", "Joel Slemrod": "USA", "Viliumas Malinauskas": "Litauen",
  "Lawrence W. Sherman": "USA", "Theodore Gray": "USA", "Karl Kruszelnicki": "Australien", "Keita Sato": "Japan",
  "Arnd Leike": "Tyskland", "John Trinkaus": "USA", "Eleanor Maguire": "Irland", "Lal Bihari": "Indien",
  "Gian Vittorio Caprara": "Italien", "Daniel Simons": "USA", "Christopher Chabris": "USA", "Edward Cussler": "USA",
  "Yoshiro Nakamatsu": "Japan", "John Mainstone": "Australien", "Francis M. Fesmire": "USA", "Glenda Browne": "Australien",
  "Brian Wansink": "USA", "Toshiyuki Nakagaki": "Japan", "Geoffrey Miller": "USA", "Dan Ariely": "USA/Israel",
  "Charles Spence": "Storbritannien", "Fumiaki Taguchi": "Japan", "Gideon Gono": "Zimbabwe", "Arturas Zuokas": "Litauen",
  "Karl Halvor Teigen": "Norge", "John Senders": "USA", "Frans de Waal": "Nederländerna", "Raymond Goldstein": "USA",
  "Marie Dacke": "Sverige", "Kiyoshi Mabuchi": "Japan", "Jaroslav Flegr": "Tjeckien", "Bruno Grossi": "Chile",
  "Elisabeth Oberzaucher": "Österrike", "Karl Grammer": "Tyskland", "Justin Schmidt": "USA", "Thomas Thwaites": "Storbritannien",
  "Fredrik Sjöberg": "Sverige", "Akira Horiuchi": "Japan", "Karen Pryor": "USA", "Fritz Strack": "Tyskland",
  "Metin Eren": "Turkiet", "Jan Zalasiewicz": "Polen", "Homei Miyashita": "Japan",
  // added: winners linked from Wikipedia's list of Ig Nobel winners (Wikidata), and
  // Bower and Chorley from their ages in 1991 (67 and 62, NZ Herald)
  "David Chorley": "Storbritannien", "Doug Bower": "Storbritannien", "Lee Kuan Yew": "Singapore", "Bijan Pakzad": "Iran/USA",
  "Don Featherstone": "USA", "George Goble": "USA", "Jacques Chirac": "Frankrike", "Robert Matthews": "Storbritannien",
  "Michael Berry": "Storbritannien", "C. W. Moeliker": "Nederländerna", "Daisuke Inoue": "Japan", "Michael Turvey": "USA/Storbritannien",
  "Ivan Schwab": "USA", "L. Mahadevan": "Indien", "John Perry": "USA", "Joseph Keller": "USA",
  "David Hu": "USA", "Charles Foster": "Storbritannien", "Daniel Oppenheimer": "USA", "Christoph Helmchen": "Tyskland",
  "Gordon Pennycook": "Kanada", "Magnus Gens": "Sverige", "Julie Mennella": "USA", "Gary Beauchamp": "USA",
  "Gilles Gignac": "Australien"
};
