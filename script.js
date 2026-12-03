// API endpoints and configuration constants
const GEOCODING_API_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_API_URL = "https://api.open-meteo.com/v1/forecast";
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_RECENT_CITIES = 5;
const TEMP_UNIT_KEY = "weather_app_temp_unit";
const RECENT_CITIES_KEY = "weather_app_recent_cities";

// Single centralized mapping for WMO weather codes (Table 1)
const WEATHER_CODE_MAP = {
  0: { label: "صاف", icon: "☀️" },
  1: { label: "کمی ابری", icon: "⛅" },
  2: { label: "کمی ابری", icon: "⛅" },
  3: { label: "ابری", icon: "☁️" },
  45: { label: "مه", icon: "🌫️" },
  48: { label: "مه", icon: "🌫️" },
  51: { label: "نم‌نم باران", icon: "🌦️" },
  53: { label: "نم‌نم باران", icon: "🌦️" },
  55: { label: "نم‌نم باران", icon: "🌦️" },
  56: { label: "نم‌نم باران", icon: "🌦️" },
  57: { label: "نم‌نم باران", icon: "🌦️" },
  61: { label: "باران", icon: "🌧️" },
  63: { label: "باران", icon: "🌧️" },
  65: { label: "باران", icon: "🌧️" },
  66: { label: "باران", icon: "🌧️" },
  67: { label: "باران", icon: "🌧️" },
  71: { label: "برف", icon: "❄️" },
  73: { label: "برف", icon: "❄️" },
  75: { label: "برف", icon: "❄️" },
  77: { label: "برف", icon: "❄️" },
  80: { label: "رگبار باران", icon: "☔" },
  81: { label: "رگبار باران", icon: "☔" },
  82: { label: "رگبار باران", icon: "☔" },
  85: { label: "رگبار برف", icon: "🌨️" },
  86: { label: "رگبار برف", icon: "🌨️" },
  95: { label: "رعد و برق", icon: "⛈️" },
  96: { label: "رعد و برق", icon: "⛈️" },
  99: { label: "رعد و برق", icon: "⛈️" }
};

// DOM element references
const searchForm = document.getElementById("search-form");
const cityInput = document.getElementById("city-input");
const searchButton = document.getElementById("search-button");
const unitToggleButton = document.getElementById("unit-toggle-btn");
const recentCitiesContainer = document.getElementById("recent-cities-container");
const recentCitiesList = document.getElementById("recent-cities-list");
const statusMessage = document.getElementById("status-message");
const citySelectionSection = document.getElementById("city-selection-section");
const cityList = document.getElementById("city-list");
const currentWeatherSection = document.getElementById("current-weather-section");
const currentWeatherCard = document.getElementById("current-weather-card");
const currentCityName = document.getElementById("current-city-name");
const currentCountryName = document.getElementById("current-country-name");
const staleBadge = document.getElementById("stale-badge");
const currentIcon = document.getElementById("current-icon");
const currentDesc = document.getElementById("current-desc");
const currentTemp = document.getElementById("current-temp");
const currentApparentTemp = document.getElementById("current-apparent-temp");
const currentHumidity = document.getElementById("current-humidity");
const currentWind = document.getElementById("current-wind");
const forecastSection = document.getElementById("forecast-section");
const forecastGrid = document.getElementById("forecast-grid");

// Mutable UI and weather state
const appState = {
  isLoading: false,
  tempUnit: "C",
  currentCity: null,
  currentWeatherData: null,
  isStaleData: false
};

// Return the Persian weather description and icon from the single Table 1 mapping
function getWeatherInfo(code) {
  return WEATHER_CODE_MAP[code] || { label: "نامشخص", icon: "❓" };
}

// Build a stable coordinate-based cache key so Persian and English names share one entry
function buildCacheKey(latitude, longitude) {
  const lat = Number(latitude).toFixed(4);
  const lon = Number(longitude).toFixed(4);
  return `weather_cache_${lat}_${lon}`;
}

// Safely read and parse JSON from localStorage
function readFromStorage(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

// Safely serialize and save a value to localStorage
function writeToStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    // Ignore storage quota or private-mode errors gracefully
  }
}

// Load saved temperature unit preference ("C" or "F") from localStorage
function loadTempUnit() {
  try {
    const saved = localStorage.getItem(TEMP_UNIT_KEY);
    return saved === "F" ? "F" : "C";
  } catch (error) {
    return "C";
  }
}

// Save temperature unit preference to localStorage
function saveTempUnit(unit) {
  try {
    localStorage.setItem(TEMP_UNIT_KEY, unit);
  } catch (error) {
    // Ignore storage errors gracefully
  }
}

// Update the unit toggle button text to reflect the active unit
function updateUnitToggleButton() {
  if (appState.tempUnit === "F") {
    unitToggleButton.textContent = "یکای دما: فارنهایت (°F)";
  } else {
    unitToggleButton.textContent = "یکای دما: سلسیوس (°C)";
  }
}

// Convert Celsius temperature to the active display unit and format cleanly
function formatTemperature(celsiusValue) {
  if (celsiusValue === null || celsiusValue === undefined || Number.isNaN(celsiusValue)) {
    return "نامشخص";
  }
  const converted = appState.tempUnit === "F"
    ? (celsiusValue * 9) / 5 + 32
    : celsiusValue;
  const rounded = Math.round(converted * 10) / 10;
  const normalized = rounded === 0 ? 0 : rounded;
  return `${normalized} °${appState.tempUnit}`;
}

// Format a YYYY-MM-DD date string as "امروز" for day 0 or Persian weekday name for subsequent days
function formatForecastDay(dateString, index) {
  if (index === 0) {
    return "امروز";
  }
  return new Date(dateString).toLocaleDateString("fa-IR", {
    weekday: "long",
    timeZone: "UTC"
  });
}

// Display an inline status, cache, warning, or error message without using alert()
function showMessage(text, type) {
  statusMessage.textContent = text;
  statusMessage.className = `status-message is-${type}`;
}

// Hide and clear the inline status message container
function clearMessage() {
  statusMessage.textContent = "";
  statusMessage.className = "status-message hidden";
}

// Toggle loading state and disable interactive request buttons to prevent duplicate submissions
function setLoadingState(loading) {
  appState.isLoading = loading;
  searchButton.disabled = loading;
  searchButton.textContent = loading ? "در حال دریافت..." : "جستجو";

  const extraButtons = document.querySelectorAll(".city-option-btn, .recent-city-btn");
  extraButtons.forEach(disableButtonWithState);
}

// Helper callback to synchronize a button's disabled property with appState.isLoading
function disableButtonWithState(button) {
  button.disabled = appState.isLoading;
}

// Hide the city disambiguation list and clear its items
function hideCitySelection() {
  citySelectionSection.classList.add("hidden");
  cityList.textContent = "";
}

// Hide both the current weather card and 7-day forecast section
function hideWeatherSections() {
  currentWeatherSection.classList.add("hidden");
  forecastSection.classList.add("hidden");
}

// Check if two city objects refer to the same geographic coordinates
function isSameCoordinates(cityA, cityB) {
  return (
    Number(cityA.latitude).toFixed(4) === Number(cityB.latitude).toFixed(4) &&
    Number(cityA.longitude).toFixed(4) === Number(cityB.longitude).toFixed(4)
  );
}

// Save a viewed city at the front of the 5-item recent cities list in localStorage
function addRecentCity(city) {
  const existing = readFromStorage(RECENT_CITIES_KEY);
  const currentList = Array.isArray(existing) ? existing : [];

  const normalizedCity = {
    name: city.name,
    admin1: city.admin1 || "",
    country: city.country || "",
    latitude: city.latitude,
    longitude: city.longitude
  };

  // Keep up to 5 unique cities ordered from most recent to oldest
  const deduplicated = [];
  for (let i = 0; i < currentList.length; i += 1) {
    if (!isSameCoordinates(currentList[i], normalizedCity)) {
      deduplicated.push(currentList[i]);
    }
  }

  const updated = [normalizedCity, ...deduplicated].slice(0, MAX_RECENT_CITIES);
  writeToStorage(RECENT_CITIES_KEY, updated);
  renderRecentCities();
}

// Render the recent cities shortcut buttons below the search form
function renderRecentCities() {
  const saved = readFromStorage(RECENT_CITIES_KEY);
  const cities = Array.isArray(saved) ? saved : [];
  recentCitiesList.textContent = "";

  if (cities.length === 0) {
    recentCitiesContainer.classList.add("hidden");
    return;
  }

  for (let i = 0; i < cities.length; i += 1) {
    const city = cities[i];
    const button = createRecentCityButton(city);
    recentCitiesList.appendChild(button);
  }

  recentCitiesContainer.classList.remove("hidden");
}

// Create a single clickable button element for a recent city shortcut
function createRecentCityButton(city) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "recent-city-btn";
  button.disabled = appState.isLoading;
  button.textContent = city.country ? `${city.name} (${city.country})` : city.name;
  button.addEventListener("click", createCityClickHandler(city));
  return button;
}

// Return a click event handler bound to a specific city object
function createCityClickHandler(city) {
  // Trigger weather loading for the bound city without repeating geocoding
  return async function onCitySelected() {
    if (appState.isLoading) {
      return;
    }
    setLoadingState(true);
    try {
      await processWeatherForCity(city);
    } finally {
      setLoadingState(false);
    }
  };
}

// Render selectable city list when geocoding returns more than one match
function renderCitySelection(cities) {
  cityList.textContent = "";

  for (let i = 0; i < cities.length; i += 1) {
    const city = cities[i];
    const listItem = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "city-option-btn";

    const nameSpan = document.createElement("span");
    nameSpan.className = "city-option-name";
    nameSpan.textContent = city.name;

    const metaParts = [city.admin1, city.country].filter(Boolean);
    const metaSpan = document.createElement("span");
    metaSpan.className = "city-option-meta";
    metaSpan.textContent = metaParts.join("، ");

    button.appendChild(nameSpan);
    button.appendChild(metaSpan);
    button.addEventListener("click", createCityClickHandler(city));

    listItem.appendChild(button);
    cityList.appendChild(listItem);
  }

  citySelectionSection.classList.remove("hidden");
}

// Render the large current weather card and toggle only CSS classes for day/night themes
function renderCurrentWeather(city, weatherData, isStale) {
  const current = weatherData.current;
  const units = weatherData.current_units || {};
  const weatherInfo = getWeatherInfo(current.weather_code);
  const isDay = current.is_day === 1;

  // Apply day or night visual styling solely through CSS classes
  currentWeatherCard.classList.toggle("is-day", isDay);
  currentWeatherCard.classList.toggle("is-night", !isDay);

  currentCityName.textContent = city.name;
  currentCountryName.textContent = city.country || "";
  staleBadge.classList.toggle("hidden", !isStale);

  currentIcon.textContent = weatherInfo.icon;
  currentDesc.textContent = weatherInfo.label;
  currentTemp.textContent = formatTemperature(current.temperature_2m);
  currentApparentTemp.textContent = formatTemperature(current.apparent_temperature);

  const humidityUnit = units.relative_humidity_2m || "%";
  const windUnit = units.wind_speed_10m || "km/h";
  currentHumidity.textContent = `${current.relative_humidity_2m} ${humidityUnit}`;
  currentWind.textContent = `${current.wind_speed_10m} ${windUnit}`;

  currentWeatherSection.classList.remove("hidden");
}

// Render the seven daily forecast cards from Open-Meteo's parallel arrays
function renderForecast(weatherData) {
  const daily = weatherData.daily;
  forecastGrid.textContent = "";

  const totalDays = Array.isArray(daily.time) ? daily.time.length : 0;
  for (let i = 0; i < totalDays; i += 1) {
    const card = createForecastCard(daily, i);
    forecastGrid.appendChild(card);
  }

  forecastSection.classList.remove("hidden");
}

// Build a single daily forecast card for day index i
function createForecastCard(daily, index) {
  const card = document.createElement("article");
  card.className = "forecast-card";

  const dayEl = document.createElement("p");
  dayEl.className = "forecast-day";
  dayEl.textContent = formatForecastDay(daily.time[index], index);

  const weatherInfo = getWeatherInfo(daily.weather_code[index]);

  const iconEl = document.createElement("span");
  iconEl.className = "forecast-icon";
  iconEl.setAttribute("aria-hidden", "true");
  iconEl.textContent = weatherInfo.icon;

  const descEl = document.createElement("p");
  descEl.className = "forecast-desc";
  descEl.textContent = weatherInfo.label;

  const tempsEl = document.createElement("div");
  tempsEl.className = "forecast-temps";

  const maxEl = document.createElement("span");
  maxEl.className = "temp-max ltr-value";
  maxEl.setAttribute("dir", "ltr");
  maxEl.textContent = `↑ ${formatTemperature(daily.temperature_2m_max[index])}`;

  const minEl = document.createElement("span");
  minEl.className = "temp-min ltr-value";
  minEl.setAttribute("dir", "ltr");
  minEl.textContent = `↓ ${formatTemperature(daily.temperature_2m_min[index])}`;

  tempsEl.appendChild(maxEl);
  tempsEl.appendChild(minEl);

  const precipProb = daily.precipitation_probability_max?.[index];
  const precipEl = document.createElement("p");
  precipEl.className = "forecast-precip";
  precipEl.textContent = precipProb !== null && precipProb !== undefined
    ? `احتمال بارش: ${precipProb}%`
    : "احتمال بارش: نامشخص";

  card.appendChild(dayEl);
  card.appendChild(iconEl);
  card.appendChild(descEl);
  card.appendChild(tempsEl);
  card.appendChild(precipEl);

  return card;
}

// Re-render currently displayed weather cards using existing data (used on unit switch)
function renderActiveWeatherView() {
  if (!appState.currentCity || !appState.currentWeatherData) {
    return;
  }
  renderCurrentWeather(
    appState.currentCity,
    appState.currentWeatherData,
    appState.isStaleData
  );
  renderForecast(appState.currentWeatherData);
}

// Query API 1 (Geocoding) to retrieve matching cities for the given search string
async function fetchCities(cityName) {
  const url = `${GEOCODING_API_URL}?name=${encodeURIComponent(cityName)}&count=5&language=fa`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Geocoding request failed with status ${response.status}`);
  }
  const data = await response.json();
  return Array.isArray(data.results) ? data.results : [];
}

// Query API 2 (Forecast) for current conditions and 7-day forecast at given coordinates
async function fetchWeatherForecast(latitude, longitude) {
  const url = `${FORECAST_API_URL}?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Forecast request failed with status ${response.status}`);
  }
  return response.json();
}

// Load weather for a selected city using 30-minute coordinate cache with stale-data fallback
async function processWeatherForCity(city) {
  hideCitySelection();

  const cacheKey = buildCacheKey(city.latitude, city.longitude);
  const cachedEntry = readFromStorage(cacheKey);
  const now = Date.now();

  // Serve directly from cache if data exists and is less than 30 minutes old
  if (
    cachedEntry &&
    cachedEntry.data &&
    typeof cachedEntry.timestamp === "number" &&
    now - cachedEntry.timestamp < CACHE_TTL_MS
  ) {
    const minutesAgo = Math.floor((now - cachedEntry.timestamp) / 60000);
    const ageLabel = minutesAgo < 1 ? "کمتر از یک دقیقه پیش" : `${minutesAgo} دقیقه پیش`;

    showMessage(`داده از حافظه موقت بازیابی شد (${ageLabel}).`, "cache");
    appState.currentCity = city;
    appState.currentWeatherData = cachedEntry.data;
    appState.isStaleData = false;
    renderActiveWeatherView();
    addRecentCity(city);
    return;
  }

  // Fetch fresh forecast data when cache is missing or older than 30 minutes
  showMessage("در حال دریافت وضعیت هوا...", "info");
  try {
    const freshData = await fetchWeatherForecast(city.latitude, city.longitude);
    writeToStorage(cacheKey, {
      timestamp: Date.now(),
      data: freshData
    });

    clearMessage();
    appState.currentCity = city;
    appState.currentWeatherData = freshData;
    appState.isStaleData = false;
    renderActiveWeatherView();
    addRecentCity(city);
  } catch (error) {
    // Bonus 1: fall back to older cached data with "دادهٔ قدیمی" label on network errors
    if (cachedEntry && cachedEntry.data) {
      showMessage(
        "خطا در برقراری ارتباط با سرویس هواشناسی. آخرین دادهٔ ذخیره‌شده نمایش داده می‌شود.",
        "warning"
      );
      appState.currentCity = city;
      appState.currentWeatherData = cachedEntry.data;
      appState.isStaleData = true;
      renderActiveWeatherView();
      addRecentCity(city);
    } else {
      appState.currentCity = null;
      appState.currentWeatherData = null;
      appState.isStaleData = false;
      hideWeatherSections();
      showMessage(
        "خطا در دریافت اطلاعات وضعیت هوا. لطفاً اتصال اینترنت خود را بررسی کنید و دوباره تلاش کنید.",
        "error"
      );
    }
  }
}

// Handle city search form submission via button click or Enter key without reloading
async function handleSearchSubmit(event) {
  event.preventDefault();
  if (appState.isLoading) {
    return;
  }

  const query = cityInput.value.trim();
  if (!query) {
    showMessage("لطفاً نام یک شهر را وارد کنید.", "error");
    return;
  }

  setLoadingState(true);
  hideCitySelection();
  showMessage("در حال جستجوی شهر...", "info");

  try {
    const results = await fetchCities(query);

    if (results.length === 0) {
      appState.currentCity = null;
      appState.currentWeatherData = null;
      appState.isStaleData = false;
      hideWeatherSections();
      showMessage("شهری با این نام پیدا نشد", "error");
      return;
    }

    if (results.length === 1) {
      await processWeatherForCity(results[0]);
      return;
    }

    clearMessage();
    renderCitySelection(results);
  } catch (error) {
    appState.currentCity = null;
    appState.currentWeatherData = null;
    appState.isStaleData = false;
    hideWeatherSections();
    showMessage(
      "خطا در برقراری ارتباط با سرویس جستجوی شهر. لطفاً دوباره تلاش کنید.",
      "error"
    );
  } finally {
    setLoadingState(false);
  }
}

// Toggle temperature unit between Celsius and Fahrenheit without making an API request
function handleUnitToggle() {
  appState.tempUnit = appState.tempUnit === "C" ? "F" : "C";
  saveTempUnit(appState.tempUnit);
  updateUnitToggleButton();
  renderActiveWeatherView();
}

// Initialize persisted user preferences, recent cities, and event listeners on load
function initApp() {
  appState.tempUnit = loadTempUnit();
  updateUnitToggleButton();
  renderRecentCities();

  searchForm.addEventListener("submit", handleSearchSubmit);
  unitToggleButton.addEventListener("click", handleUnitToggle);
}

initApp();