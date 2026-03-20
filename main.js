const MONITORED_LOCATIONS = [
  { name: "Kanha National Park", lat: 22.3345, lng: 80.6115, cluster: true },
  { name: "New Delhi, India", lat: 28.6139, lng: 77.209 },
  { name: "Cairo, Egypt", lat: 30.0444, lng: 31.2357 },
  { name: "Norilsk, Russia", lat: 69.3497, lng: 88.2024 },
  { name: "Mawsynram, India", lat: 25.2975, lng: 91.5826 },
  { name: "Manaus, Brazil", lat: -3.119, lng: -60.0217 },
  { name: "Zurich, Switzerland", lat: 47.3769, lng: 8.5417 },
  { name: "Reykjavik, Iceland", lat: 64.1466, lng: -21.9426 },
  { name: "Wellington, New Zealand", lat: -41.2865, lng: 174.7762 }
];

const aiState = {
  latestLocationData: [],
  isLoadingData: false,
  isThinking: false
};

document.addEventListener("DOMContentLoaded", () => {
  const map = L.map("map").setView([20.5937, 78.9629], 4);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors"
  }).addTo(map);

  const chatHistory = document.getElementById("ai-chat-history");
  const statusMessage = document.getElementById("ai-status");
  const promptInput = document.getElementById("ai-prompt-input");
  const sendButton = document.getElementById("ai-send-button");
  const promptButtons = document.querySelectorAll(".static-prompt-btn");

  function createColorIcon(color) {
    return new L.Icon({
      iconUrl: `https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-${color}.png`,
      shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png",
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
      shadowSize: [41, 41]
    });
  }

  const greenIcon = createColorIcon("green");
  const yellowIcon = createColorIcon("gold");
  const redIcon = createColorIcon("red");
  const blueIcon = createColorIcon("blue");

  function getStatusLabel(value, low, medium) {
    if (value <= low) return '<span class="safe">Safe</span>';
    if (value <= medium) return '<span class="moderate">Moderate</span>';
    return '<span class="danger">Dangerous</span>';
  }

  function getTempStatus(temp) {
    if (temp < 5 || temp > 40) return '<span class="danger">Dangerous</span>';
    if (temp < 15 || temp > 35) return '<span class="moderate">Moderate</span>';
    return '<span class="safe">Safe</span>';
  }

  function classifyValue(value, low, medium) {
    if (value <= low) return "safe";
    if (value <= medium) return "moderate";
    return "danger";
  }

  function classifyTemperature(temp) {
    if (temp < 5 || temp > 40) return "danger";
    if (temp < 15 || temp > 35) return "moderate";
    return "safe";
  }

  function summarizeOverallStatus(statuses) {
    if (statuses.includes("danger")) return "danger";
    if (statuses.includes("moderate")) return "moderate";
    return "safe";
  }

  function formatMetric(value, unit) {
    if (typeof value !== "number" || Number.isNaN(value)) {
      return "Unavailable";
    }
    return `${value.toFixed(1)} ${unit}`;
  }

  async function fetchLocationMetrics(location) {
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${location.lat}&longitude=${location.lng}&current=temperature_2m,precipitation,cloudcover,wind_speed_10m&timezone=auto`;
    const airQualityUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${location.lat}&longitude=${location.lng}&hourly=pm10,pm2_5,carbon_monoxide,ozone&timezone=auto`;

    const [weatherRes, airRes] = await Promise.all([fetch(weatherUrl), fetch(airQualityUrl)]);

    if (!weatherRes.ok || !airRes.ok) {
      throw new Error(`Unable to fetch metrics for ${location.name}.`);
    }

    const weatherData = await weatherRes.json();
    const airData = await airRes.json();

    if (!weatherData.current || !airData.hourly) {
      throw new Error(`Invalid metrics returned for ${location.name}.`);
    }

    const current = weatherData.current;
    const air = airData.hourly;
    const temp = current.temperature_2m;
    const rain = current.precipitation;
    const cloud = current.cloudcover;
    const wind = current.wind_speed_10m;
    const pm25 = air.pm2_5?.[0];
    const pm10 = air.pm10?.[0];
    const co = air.carbon_monoxide?.[0];
    const ozone = air.ozone?.[0];

    const statuses = {
      temperature: classifyTemperature(temp),
      rainfall: classifyValue(rain, 10, 50),
      cloudCover: classifyValue(cloud, 60, 90),
      wind: classifyValue(wind, 20, 35),
      pm25: classifyValue(pm25, 12, 35),
      pm10: classifyValue(pm10, 50, 100),
      carbonMonoxide: classifyValue(co, 4400, 9400),
      ozone: classifyValue(ozone, 100, 180)
    };

    return {
      name: location.name,
      lat: location.lat,
      lng: location.lng,
      metrics: {
        temperatureC: temp,
        rainfallMm: rain,
        cloudCoverPct: cloud,
        windSpeedKmh: wind,
        pm25,
        pm10,
        carbonMonoxideUgM3: co,
        ozoneUgM3: ozone
      },
      statuses,
      overallStatus: summarizeOverallStatus(Object.values(statuses))
    };
  }

  function buildPopupContent(locationSnapshot) {
    const { name, lat, lng, metrics } = locationSnapshot;

    return `
      <div class="popup-content">
        <strong>${name}</strong><br/>
        <em>Latitude: ${lat.toFixed(5)}, Longitude: ${lng.toFixed(5)}</em><br/><br/>
        <strong>Weather Info</strong><br/>
        Temperature: ${formatMetric(metrics.temperatureC, "C")} - ${getTempStatus(metrics.temperatureC)}<br/>
        Rainfall: ${formatMetric(metrics.rainfallMm, "mm")} - ${getStatusLabel(metrics.rainfallMm, 10, 50)}<br/>
        Wind: ${formatMetric(metrics.windSpeedKmh, "km/h")} - ${getStatusLabel(metrics.windSpeedKmh, 20, 35)}<br/>
        Cloud Cover: ${formatMetric(metrics.cloudCoverPct, "%")} - ${getStatusLabel(metrics.cloudCoverPct, 60, 90)}<br/><br/>
        <strong>Air Quality</strong><br/>
        PM2.5: ${formatMetric(metrics.pm25, "ug/m3")} - ${getStatusLabel(metrics.pm25, 12, 35)}<br/>
        PM10: ${formatMetric(metrics.pm10, "ug/m3")} - ${getStatusLabel(metrics.pm10, 50, 100)}<br/>
        CO: ${formatMetric(metrics.carbonMonoxideUgM3, "ug/m3")} - ${getStatusLabel(metrics.carbonMonoxideUgM3, 4400, 9400)}<br/>
        Ozone: ${formatMetric(metrics.ozoneUgM3, "ug/m3")} - ${getStatusLabel(metrics.ozoneUgM3, 100, 180)}
      </div>
    `;
  }

  function applyMarkerStatus(marker, circle, overallStatus) {
    let color = "green";
    let icon = greenIcon;

    if (overallStatus === "danger") {
      color = "red";
      icon = redIcon;
    } else if (overallStatus === "moderate") {
      color = "orange";
      icon = yellowIcon;
    }

    marker.setIcon(icon);
    circle.setStyle({
      color,
      fillColor: color,
      fillOpacity: 0.2,
      fill: true
    });
  }

  function createMarker(lat, lng, locationName) {
    const marker = L.marker([lat, lng], { icon: blueIcon }).addTo(map);
    const circle = L.circle([lat, lng], {
      radius: 50,
      color: "#007bff",
      weight: 2,
      fill: false,
      dashArray: "6, 6"
    }).addTo(map);

    marker.bindPopup("<b>Click to load location data.</b>");

    marker.on("click", async () => {
      marker.setPopupContent("<b>Loading data...</b>");

      try {
        const snapshot = await fetchLocationMetrics({ name: locationName, lat, lng });
        applyMarkerStatus(marker, circle, snapshot.overallStatus);
        marker.setPopupContent(buildPopupContent(snapshot));
      } catch (error) {
        console.error(error);
        marker.setPopupContent("Failed to load data for this location.");
      }
    });
  }

  function appendMessage(text, sender) {
    const message = document.createElement("div");
    message.className = `ai-message ${sender}-message`;
    message.innerText = text;
    chatHistory.appendChild(message);
    chatHistory.scrollTop = chatHistory.scrollHeight;
  }

  function setWidgetBusy(isBusy) {
    aiState.isThinking = isBusy;
    sendButton.disabled = isBusy;
    promptInput.disabled = isBusy;
    promptButtons.forEach((button) => {
      button.disabled = isBusy;
    });
  }

  async function refreshAiContext() {
    aiState.isLoadingData = true;
    statusMessage.innerText = "Collecting live environmental data for the assistant...";

    try {
      aiState.latestLocationData = await Promise.all(
        MONITORED_LOCATIONS.map((location) => fetchLocationMetrics(location))
      );

      const dangerousCount = aiState.latestLocationData.filter(
        (location) => location.overallStatus === "danger"
      ).length;

      statusMessage.innerText =
        dangerousCount > 0
          ? `Live data loaded. ${dangerousCount} monitored location(s) currently look dangerous.`
          : "Live data loaded. Ask about air quality, risk hotspots, or safer locations.";
    } catch (error) {
      console.error("Unable to prepare AI context:", error);
      statusMessage.innerText =
        "Live monitoring data could not be prepared. The assistant may have less context right now.";
    } finally {
      aiState.isLoadingData = false;
    }
  }

  async function askAssistant(prompt) {
    if (!prompt || aiState.isThinking) {
      return;
    }

    appendMessage(prompt, "user");
    setWidgetBusy(true);

    try {
      if (!aiState.latestLocationData.length && !aiState.isLoadingData) {
        await refreshAiContext();
      }

      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          prompt,
          locationData: aiState.latestLocationData
        })
      });

      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error || "The assistant could not generate a response.");
      }

      appendMessage(payload.answer, "model");
    } catch (error) {
      console.error("Assistant error:", error);
      appendMessage(
        error.message ||
          "The assistant is unavailable right now. Check the server and API key configuration.",
        "model"
      );
    } finally {
      promptInput.value = "";
      setWidgetBusy(false);
      promptInput.focus();
    }
  }

  sendButton.addEventListener("click", () => {
    askAssistant(promptInput.value.trim());
  });

  promptInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      askAssistant(promptInput.value.trim());
    }
  });

  promptButtons.forEach((button) => {
    button.addEventListener("click", () => {
      askAssistant(button.innerText.trim());
    });
  });

  const forestLat = 22.3345;
  const forestLng = 80.6115;
  const spacing = 0.0009;

  for (let i = -2; i <= 2; i += 1) {
    for (let j = -2; j <= 2; j += 1) {
      createMarker(forestLat + i * spacing, forestLng + j * spacing, "Kanha National Park");
    }
  }

  MONITORED_LOCATIONS.filter((location) => !location.cluster).forEach((location) => {
    createMarker(location.lat, location.lng, location.name);
  });

  refreshAiContext();
});
