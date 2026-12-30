/* MultiWeather（鸿蒙天气）图标资源映射
   图标资源来自用户提供的 MultiWeather 工程（common/media 与 features/weather/media）：
   - 天气状况（彩色 SVG）：晴 / 多云 / 阴 / 小雨 / 雨 / 日落
   - 气象与生活指标（白色 SVG，用 CSS mask 着色）：温度 / 感冒 / 湿度 / 风 / 风向 / 运动 / 紫外线 / 穿衣
   图标包暂缺的天气类别：夜间月亮、雪、雷阵雨、雾/霾、大风
   → 这些类别在 WeatherIcon 中回退到 Bootstrap Icons，待补齐同套 SVG 后在此登记即可 */
import sunny from '../assets/weather-icons/ic_weather_sunny.svg'
import cloudy from '../assets/weather-icons/ic_weather_cloudy.svg'
import yin from '../assets/weather-icons/ic_weather_yin.svg'
import lightrain from '../assets/weather-icons/ic_weather_lightrain.svg'
import rain from '../assets/weather-icons/ic_weather_rain.svg'
import sunset from '../assets/weather-icons/ic_weather_sunset.svg'
import breeze from '../assets/weather-icons/icon_breeze.svg'
import cloth from '../assets/weather-icons/icon_cloth.svg'
import cold from '../assets/weather-icons/icon_cold.svg'
import humidity from '../assets/weather-icons/icon_humidity.svg'
import southerly from '../assets/weather-icons/icon_southerly.svg'
import sport from '../assets/weather-icons/icon_sport.svg'
import temperature from '../assets/weather-icons/icon_temperature.svg'
import uv from '../assets/weather-icons/icon_uv.svg'

/* 语义图标名（qweatherIcon / wmoInfo 的返回值） → MultiWeather 天气状况图标 */
export const WEATHER_ICON_ASSETS = {
  sun: sunny,
  'cloud-sun': cloudy,
  cloud: yin,
  'light-rain': lightrain,
  'cloud-rain': rain,
  sunset,
}

/* MultiWeather 工程里没有对应资源的类别 → Bootstrap Icons 兜底名 */
export const WEATHER_ICON_FALLBACKS = {
  moon: 'moon',
  'cloud-snow': 'cloud-snow',
  'cloud-lightning': 'cloud-lightning',
  'cloud-fog': 'cloud-fog',
  wind: 'wind',
}

/* 尚未提供同套图标的天气类别（供界面提示或后续补齐资源时对照） */
export const WEATHER_ICON_MISSING = [
  { key: 'moon', label: '夜间 / 月亮' },
  { key: 'cloud-snow', label: '雪' },
  { key: 'cloud-lightning', label: '雷阵雨' },
  { key: 'cloud-fog', label: '雾 / 霾' },
  { key: 'wind', label: '大风 / 沙尘' },
]

/* 指标与生活指数图标（白色 SVG，通过 CSS mask 用 currentColor 着色） */
export const METRIC_ICON_ASSETS = {
  temperature,
  cold,
  humidity,
  breeze,
  southerly,
  sport,
  uv,
  cloth,
}

export function weatherIconSrc(name) {
  return WEATHER_ICON_ASSETS[name] || ''
}

export function weatherIconFallback(name) {
  return WEATHER_ICON_FALLBACKS[name] || name
}

export function metricIconSrc(key) {
  return METRIC_ICON_ASSETS[key] || ''
}
