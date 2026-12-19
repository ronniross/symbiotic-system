import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, Optional

# Coordinates for Balneário Camboriú, Santa Catarina (BC - SC), Brazil
LOCATION_NAME = "Balneário Camboriú, SC (Brazil)"
LATITUDE = -26.9906
LONGITUDE = -48.6348
TIMEZONE = "America/Sao_Paulo"

WEATHER_API_URL = "https://api.open-meteo.com/v1/forecast"
AIR_QUALITY_API_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"


def fetch_json(base_url: str, params: Dict[str, Any], timeout: int = 10) -> Dict[str, Any]:
    query = urllib.parse.urlencode(params)
    url = f"{base_url}?{query}"
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "bc-sc-weather-aqi/1.0"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8"))


def get_weather(lat: float, lon: float, timezone: str = "auto") -> Dict[str, Any]:
    return fetch_json(
        WEATHER_API_URL,
        {
            "latitude": lat,
            "longitude": lon,
            "current": "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m",
            "timezone": timezone,
        },
    )


def get_air_quality(lat: float, lon: float, timezone: str = "auto") -> Dict[str, Any]:
    return fetch_json(
        AIR_QUALITY_API_URL,
        {
            "latitude": lat,
            "longitude": lon,
            "current": "us_aqi,european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,carbon_monoxide",
            "timezone": timezone,
        },
    )


def classify_us_aqi(aqi: Optional[float]) -> str:
    if aqi is None:
        return "Unavailable"
    if aqi <= 50:
        return "Good"
    if aqi <= 100:
        return "Moderate"
    if aqi <= 150:
        return "Unhealthy for Sensitive Groups"
    if aqi <= 200:
        return "Unhealthy"
    if aqi <= 300:
        return "Very Unhealthy"
    return "Hazardous"


def format_metric(value: Any, unit: str = "") -> str:
    if value is None:
        return "N/A"
    if not unit:
        return str(value)
    if unit in ("°C", "°F", "%"):
        return f"{value}{unit}"
    return f"{value} {unit}"


def main() -> int:
    try:
        weather_data = get_weather(LATITUDE, LONGITUDE, TIMEZONE)
        air_data = get_air_quality(LATITUDE, LONGITUDE, TIMEZONE)
    except urllib.error.HTTPError as exc:
        print(f"HTTP error while fetching data: {exc.code} {exc.reason}", file=sys.stderr)
        return 1
    except urllib.error.URLError as exc:
        print(f"Network error while fetching data: {exc.reason}", file=sys.stderr)
        return 1
    except (OSError, json.JSONDecodeError) as exc:
        print(f"Failed to retrieve or parse data: {exc}", file=sys.stderr)
        return 1

    w_curr = weather_data.get("current", {})
    w_units = weather_data.get("current_units", {})

    a_curr = air_data.get("current", {})
    a_units = air_data.get("current_units", {})

    us_aqi = a_curr.get("us_aqi")

    print(f"=== {LOCATION_NAME} ===")
    print(f"Coordinates: {LATITUDE}, {LONGITUDE}")
    print()
    print("--- Temperature & Weather ---")
    print(f"Observed at:  {w_curr.get('time', 'N/A')}")
    print(f"Temperature:  {format_metric(w_curr.get('temperature_2m'), w_units.get('temperature_2m', ''))}")
    print(f"Feels like:   {format_metric(w_curr.get('apparent_temperature'), w_units.get('apparent_temperature', ''))}")
    print(f"Humidity:     {format_metric(w_curr.get('relative_humidity_2m'), w_units.get('relative_humidity_2m', ''))}")
    print(f"Wind speed:   {format_metric(w_curr.get('wind_speed_10m'), w_units.get('wind_speed_10m', ''))}")
    print()
    print("--- Air Quality ---")
    print(f"Observed at:  {a_curr.get('time', 'N/A')}")
    print(f"US AQI:       {format_metric(us_aqi)} ({classify_us_aqi(us_aqi)})")
    print(f"European AQI: {format_metric(a_curr.get('european_aqi'))}")
    print(f"PM2.5:        {format_metric(a_curr.get('pm2_5'), a_units.get('pm2_5', ''))}")
    print(f"PM10:         {format_metric(a_curr.get('pm10'), a_units.get('pm10', ''))}")
    print(f"Ozone (O3):   {format_metric(a_curr.get('ozone'), a_units.get('ozone', ''))}")
    print(f"NO2:          {format_metric(a_curr.get('nitrogen_dioxide'), a_units.get('nitrogen_dioxide', ''))}")
    print(f"CO:           {format_metric(a_curr.get('carbon_monoxide'), a_units.get('carbon_monoxide', ''))}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())