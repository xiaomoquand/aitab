<template>
  <div class="view settings-view">
    <div class="rise">
      <h2 class="page-title">设置</h2>
      <p class="page-sub">接入大模型与个性化你的班级大屏工具箱</p>
    </div>

    <MotionPanes v-model="activeTab" :tabs="settingsTabs" class="settings-tabs">
    <!-- AI 大模型服务配置 -->
    <section ref="aiCardRef" class="set-card card rise ai-config" :class="{ flash: aiFlash }" style="animation-delay: 0.03s">
      <div class="ai-title-row">
        <p class="set-title" style="margin-bottom: 0"><Icon name="sparkles" :size="16" /> AI 大模型服务</p>
        <span class="ai-state-pill" :class="{ on: isAiConfigured }">
          {{ isAiConfigured ? '已接入在线大模型' : '当前使用本地智能' }}
        </span>
      </div>
      <p class="ai-sub-desc">配置后 AI 助手将获得真实大模型问答、流式输出、图片识别与工具调用能力</p>

      <!-- AI 助手自定义头像：自动裁切居中正方形并压缩为 dataURL 存本机 -->
      <div class="avatar-setting">
        <AiAvatar :size="54" />
        <div class="avatar-meta">
          <span class="field-label" style="margin-bottom: 2px">AI 助手头像</span>
          <span class="avatar-tip">{{ settings.ai.avatar ? '已使用自定义头像，仅保存在本机浏览器' : '默认显示渐变机器人图标，可上传图片自定义' }}</span>
        </div>
        <div class="avatar-actions">
          <button type="button" class="avatar-btn" @click="avatarInput?.click()">
            <Icon name="image" :size="13" /> {{ settings.ai.avatar ? '更换头像' : '上传头像' }}
          </button>
          <button v-if="settings.ai.avatar" type="button" class="avatar-btn" @click="resetAvatar">
            <Icon name="refresh" :size="12" /> 恢复默认
          </button>
        </div>
        <input ref="avatarInput" class="avatar-file" type="file" accept="image/*" @change="onAvatarPicked" />
      </div>

      <!-- 服务商预设 -->
      <div class="preset-chips">
        <button
          v-for="p in AI_PRESETS"
          :key="p.id"
          class="preset-chip"
          :class="{ active: settings.ai.preset === p.id }"
          @click="selectPreset(p.id)"
        >
          {{ p.id === 'zhipu' ? '智谱 GLM' : p.id === 'siliconflow' ? '硅基流动' : p.id === 'kimi' ? 'Kimi' : p.id === 'qwen' ? '通义千问' : p.id === 'ollama' ? 'Ollama' : p.id === 'openai' ? 'OpenAI' : p.id === 'custom' ? '自定义' : 'DeepSeek' }}
        </button>
      </div>

      <div class="field-group">
        <label class="field-label">接口地址 Base URL</label>
        <input v-model="settings.ai.baseUrl" class="form-input" placeholder="https://api.deepseek.com" spellcheck="false" />
      </div>

      <div class="field-group">
        <label class="field-label">API Key</label>
        <div class="key-wrap">
          <input
            v-model="settings.ai.apiKey"
            class="form-input"
            :type="showKey ? 'text' : 'password'"
            :placeholder="settings.ai.preset === 'ollama' ? '本地 Ollama 无需填写，可留空' : 'sk-...（仅保存在本机浏览器）'"
            spellcheck="false"
          />
          <button class="eye-btn" @click="showKey = !showKey" :title="showKey ? '隐藏密钥' : '显示密钥'">
            <Icon :name="showKey ? 'eye-off' : 'eye'" :size="17" />
          </button>
        </div>
      </div>

      <div class="field-group">
        <div class="model-label-row">
          <label class="field-label">模型名称</label>
          <button type="button" class="pull-models-btn" :disabled="fetchingModels" @click="loadModels">
            <Icon :name="fetchingModels ? 'refresh' : 'download'" :size="13" />
            {{ fetchingModels ? '拉取中…' : '拉取可用列表' }}
          </button>
        </div>
        <div class="model-input-row">
          <input v-model="settings.ai.model" class="form-input" list="aitab-model-datalist" placeholder="输入或选择模型 ID" spellcheck="false" />
        </div>
        <datalist id="aitab-model-datalist">
          <option v-for="mid in mergedModelIds" :key="mid" :value="mid" />
        </datalist>

        <!-- 上游可用模型列表：由 /models 拉取，展示每个模型实际返回的思考档位 -->
        <div class="remote-models" :class="{ empty: !remoteModelList.length }">
          <template v-if="remoteModelList.length">
            <div class="rm-head">
              <span>上游可用模型 <b>{{ remoteModelList.length }}</b> 个 · 点击选用</span>
              <span v-if="modelsFetchedTime" class="rm-time">更新于 {{ modelsFetchedTime }}</span>
            </div>
            <div class="rm-list">
              <button
                v-for="m in remoteModelList"
                :key="m.id"
                type="button"
                class="rm-chip"
                :class="{ active: settings.ai.model === m.id }"
                :title="`${m.id} · ${m.tierText}`"
                @click="pickRemoteModel(m)"
              >
                <span class="rm-name">{{ m.id }}</span>
                <span class="rm-tier" :class="{ fallback: !m.hasUpstreamTiers }">
                  {{ m.hasUpstreamTiers ? `${m.tiers.length}档 · ${m.tierText}` : '未返回档位 · 标准四档' }}
                </span>
                <Icon v-if="settings.ai.model === m.id" name="check" :size="12" color="var(--accent)" />
              </button>
            </div>
          </template>
          <div v-else class="rm-empty">
            <Icon name="globe" :size="14" />
            <span>{{ modelsFetchedTime ? '上游未返回可用模型，请检查接口地址与密钥' : '点击上方「拉取可用列表」，从上游 /models 接口获取当前可用的模型' }}</span>
          </div>
        </div>
      </div>

      <div class="field-group">
        <div class="temp-head">
          <label class="field-label" style="margin-bottom:0">创意温度（越低越严谨）</label>
          <span class="scale-val">{{ Number(settings.ai.temperature).toFixed(1) }}</span>
        </div>
        <input v-model.number="settings.ai.temperature" type="range" min="0" max="1.5" step="0.1" class="range-slider" />
      </div>

      <div class="ai-btns">
        <button class="btn btn-primary" style="flex:1" :disabled="testing" @click="runTest">
          <Icon name="wifi" :size="16" /> {{ testing ? '正在测试连接…' : '测试连接' }}
        </button>
      </div>

      <div v-if="testResult" class="test-result" :class="testResult.ok ? 'ok' : 'err'">
        <template v-if="testResult.ok">
          <b>✓ 连接成功</b> · {{ testResult.model }} · 延迟 {{ testResult.latency }}ms
          <p class="tr-reply">模型回复：{{ testResult.reply }}</p>
        </template>
        <template v-else>
          <b>连接未成功</b>
          <p class="tr-err-msg">{{ testResult.message }}</p>
        </template>
      </div>

      <p class="key-hint">
        密钥仅保存在当前电脑浏览器中，直连服务商接口（跨域受限时自动走本地转发）。<br />
        免费体验推荐：<a href="https://open.bigmodel.cn/" target="_blank" rel="noopener">智谱开放平台</a> 的 GLM-4-Flash（文本免费）与 GLM-4V-Flash（识图免费）。
      </p>
    </section>

    <!-- 天气接口（和风天气 QWeather） -->
    <section ref="weatherCardRef" class="set-card card rise" :class="{ 'ai-config': true, flash: weatherFlash }" style="animation-delay: 0.05s">
      <div class="ai-title-row">
        <p class="set-title" style="margin-bottom: 0"><Icon name="cloud-sun" :size="16" /> 天气接口（和风天气）</p>
        <span class="ai-state-pill" :class="{ on: settings.weather.provider === 'qweather' && isQWeatherConfigured() }">
          {{ settings.weather.provider !== 'qweather' ? '备用源 Open-Meteo' : (isQWeatherConfigured() ? '和风接口已配置' : '待填写凭据') }}
        </span>
      </div>
      <p class="ai-sub-desc">按和风官方文档接入专属 API Host + API Key 或 JWT（Ed25519）认证，使用最新 /weather/v1 与 GeoAPI 接口</p>

      <div class="preset-chips">
        <button class="preset-chip" :class="{ active: settings.weather.provider === 'qweather' }" @click="settings.weather.provider = 'qweather'">和风天气 QWeather</button>
        <button class="preset-chip" :class="{ active: settings.weather.provider === 'openmeteo' }" @click="settings.weather.provider = 'openmeteo'">Open-Meteo（免 Key 备用）</button>
      </div>

      <template v-if="settings.weather.provider === 'qweather'">
        <div class="preset-chips" style="margin-top: 4px; margin-bottom: 8px">
          <button class="preset-chip" :class="{ active: settings.weather.authType === 'apikey' }" @click="settings.weather.authType = 'apikey'">API Key 认证</button>
          <button class="preset-chip" :class="{ active: settings.weather.authType === 'jwt' }" @click="settings.weather.authType = 'jwt'">JWT 认证（文档推荐）</button>
        </div>

        <div class="field-group">
          <div class="temp-head">
            <label class="field-label" style="margin-bottom:6px">API Host（专属接口域名）</label>
            <a class="qweather-link" href="https://console.qweather.com" target="_blank" rel="noopener">打开和风控制台 ↗</a>
          </div>
          <input v-model="settings.weather.apiHost" class="form-input" placeholder="https://xxxxxxxx.xy.qweatherapi.com" spellcheck="false" />
          <p class="field-tip">在控制台「设置」中复制你的独立 API Host（公共旧域名 devapi.qweather.com 已逐步停服）。</p>
        </div>

        <div v-if="settings.weather.authType === 'apikey'" class="field-group">
          <label class="field-label">API Key（以 X-QW-Api-Key 请求头发送）</label>
          <div class="key-wrap">
            <input v-model="settings.weather.apiKey" class="form-input" :type="showWeatherKey ? 'text' : 'password'" placeholder="粘贴控制台「项目管理」中创建的 API KEY" spellcheck="false" />
            <button class="eye-btn" @click="showWeatherKey = !showWeatherKey" :title="showWeatherKey ? '隐藏密钥' : '显示密钥'">
              <Icon :name="showWeatherKey ? 'eye-off' : 'eye'" :size="17" />
            </button>
          </div>
        </div>

        <template v-else>
          <div class="field-group">
            <label class="field-label">凭据 ID（kid） · 开发者 ID（iss） · 项目 ID（sub）</label>
            <input v-model="settings.weather.jwt.kid" class="form-input" placeholder="kid：凭据 ID（控制台-项目管理中查看）" spellcheck="false" />
            <input v-model="settings.weather.jwt.iss" class="form-input mt6" placeholder="iss：开发者 ID（Q 开头 10 位，控制台-设置中查看）" spellcheck="false" />
            <input v-model="settings.weather.jwt.sub" class="form-input mt6" placeholder="sub：项目 ID（控制台-项目管理中查看）" spellcheck="false" />
          </div>
          <div class="field-group">
            <label class="field-label">Ed25519 私钥（PKCS#8 PEM 格式）</label>
            <textarea v-model="settings.weather.jwt.privateKey" class="form-input mono-input" rows="4" placeholder="-----BEGIN PRIVATE KEY-----&#10;...&#10;-----END PRIVATE KEY-----"></textarea>
            <button class="btn btn-outline btn-block mt6" style="height:34px; font-size: var(--fs-md)" :disabled="genKeyBusy" @click="genJwtKeyPair">
              <Icon name="key" :size="14" /> {{ genKeyBusy ? '正在生成密钥对…' : '一键生成 Ed25519 密钥对（本地生成，无需 OpenSSL）' }}
            </button>
          </div>
          <div v-if="generatedPublicKey" class="field-group pubkey-box">
            <label class="field-label">请复制下方公钥，粘贴到和风控制台「添加 JWT 凭据」中</label>
            <textarea class="form-input mono-input" rows="3" readonly :value="generatedPublicKey" @focus="$event.target.select()"></textarea>
            <button class="btn btn-primary btn-block mt6" style="height:32px; font-size: var(--fs-md)" @click="copyPublicKey">复制公钥到剪贴板</button>
          </div>
        </template>

        <div class="ai-btns">
          <button class="btn btn-primary" style="flex:1" :disabled="weatherTesting" @click="runWeatherTest">
            <Icon name="wifi" :size="16" /> {{ weatherTesting ? '正在测试和风接口…' : '测试天气接口' }}
          </button>
        </div>

        <div v-if="weatherTestResult" class="test-result" :class="weatherTestResult.ok ? 'ok' : 'err'">
          <template v-if="weatherTestResult.ok">
            <b>✓ 和风接口连接成功</b> · 延迟 {{ weatherTestResult.latency }}ms · {{ weatherTestResult.authType === 'jwt' ? 'JWT 认证' : 'API Key 认证' }}<br />
            <span>实测 {{ weatherTestResult.fullName }}：{{ weatherTestResult.text }}，{{ weatherTestResult.temp }}°C，湿度 {{ weatherTestResult.humidity }}%</span>
          </template>
          <template v-else>
            <b>天气接口测试未通过</b>
            <p class="tr-err-msg">{{ weatherTestResult.message }}</p>
          </template>
        </div>
      </template>
      <p v-else class="field-tip">当前使用免 Key 的 Open-Meteo 气象源；上方天气数据源会自动同步到主页天气卡片与 AI 天气问答。</p>

      <p class="key-hint">凭据仅保存在本机浏览器，接口请求不混用多种认证方式；实时天气缓存 10 分钟以节省请求额度。跨域请求会自动通过本地同源服务安全转发。</p>
    </section>

      <div class="settings-general">
    <!-- 外观 -->
    <section class="set-card card rise" style="animation-delay: 0.06s">
      <p class="set-title"><Icon name="palette" :size="16" /> 外观主题</p>
      <MotionComp
        comp="liquid-segment"
        :patches="themePatches"
        :events="['segment']"
        @ready="onThemeSegReady"
        @segment="onThemeSegment"
      />
    </section>

    <!-- 主按钮风格 -->
    <section class="set-card card rise" style="animation-delay: 0.07s">
      <p class="set-title"><Icon name="droplet-fill" :size="16" /> 主按钮风格</p>
      <div class="theme-row">
        <button
          v-for="opt in btnStyleOptions"
          :key="opt.id"
          type="button"
          class="theme-pill"
          :class="{ active: settings.general.btnStyle === opt.id }"
          @click="setBtnStyle(opt.id)"
        >
          <Icon :name="opt.icon" :size="15" />
          <span>{{ opt.label }}</span>
        </button>
      </div>
      <p class="scale-hint">液态玻璃：渐变 + 内高光（现有风格）；纯色：更贴近 iOS 原生按钮观感</p>
    </section>

    <!-- 界面缩放 -->
    <section class="set-card card rise" style="animation-delay: 0.08s">
      <div class="scale-head">
        <p class="set-title" style="margin-bottom: 0"><Icon name="monitor" :size="16" /> 界面缩放</p>
        <span class="scale-val">{{ Math.round(uiScale * 100) }}%</span>
      </div>
      <MotionComp
        comp="um-notch-slider"
        :patches="scalePatches"
        @ready="onScaleReady"
      />
      <p class="scale-hint">整体放大或缩小界面元素，窗口尺寸保持不变</p>
    </section>

    <!-- 班级信息 -->
    <section class="set-card card rise" style="animation-delay: 0.09s">
      <p class="set-title"><Icon name="home" :size="16" /> 班级信息</p>
      <div class="class-row">
        <div style="flex:1">
          <label class="field-label">班级名称（主页、点名、AI 同步使用）</label>
          <input v-model="settings.className" class="form-input" maxlength="20" placeholder="如：三年二班" />
        </div>
        <div style="width: 110px">
          <label class="field-label">学段</label>
          <select v-model="settings.schoolStage" class="form-input">
            <option value="小学">小学</option>
            <option value="初中">初中</option>
            <option value="高中">高中</option>
          </select>
        </div>
      </div>
    </section>

    <!-- 通用 -->
    <section class="set-card card rise" style="animation-delay: 0.1s">
      <p class="set-title"><Icon name="gear" :size="16" /> 通用与课堂提醒</p>
      <div v-for="row in toggles" :key="row.key" class="set-row">
        <div class="set-icon" :style="{ background: row.bg, color: row.color }">
          <Icon :name="row.icon" :size="17" />
        </div>
        <div class="set-text">
          <b>{{ row.label }}</b>
          <span>{{ row.desc }}</span>
        </div>
        <button class="switch" :class="{ on: settings.general[row.key] }" @click="toggleGeneral(row.key)" />
      </div>

      <div class="screen-btns">
        <button class="btn btn-ghost" style="flex:1" @click="enterFullscreen">
          <Icon name="expand" :size="15" /> 全屏投屏
        </button>
        <button class="btn btn-ghost" style="flex:1" @click="openFloatingWindow">
          <Icon name="pin-angle" :size="15" /> 悬浮置顶小窗
        </button>
      </div>
    </section>

    <!-- 存储与数据 -->
    <section class="set-card card rise" style="animation-delay: 0.15s">
      <p class="set-title"><Icon name="folder" :size="16" /> 存储与数据备份</p>
      <div class="cache-row">
        <div>
          <b>本机数据占用</b>
          <span>{{ storageText }}（含本地文件、聊天记录、名单与设置）</span>
        </div>
        <button class="btn btn-outline" @click="clearCache">清理缓存</button>
      </div>
      <div class="mini-bar"><span :style="{ width: storagePct + '%' }" /></div>
      <p class="scale-hint">「清理缓存」仅清除天气缓存等临时数据，不会删除你上传的文件、名单或设置。</p>
      <div class="screen-btns">
        <button class="btn btn-outline" style="flex:1" @click="exportBackup">
          <Icon name="download" :size="15" /> 导出备份
        </button>
        <button class="btn btn-outline" style="flex:1" @click="triggerImport">
          <Icon name="upload" :size="15" /> 导入备份
        </button>
        <input ref="importInputRef" type="file" accept=".json,application/json" style="display:none" @change="importBackup" />
      </div>
    </section>

    <!-- 关于 -->
    <section class="set-card card about rise" style="animation-delay: 0.2s">
      <Icon name="logo" :size="46" />
      <h3>班级 AI 工具箱</h3>
      <span class="version">Version 1.1.0 · AI 与本地能力已接入</span>
      <div class="about-btns">
        <button class="btn btn-primary" @click="helpOpen = true">
          <Icon name="message" :size="15" /> 使用帮助
        </button>
        <button class="btn btn-ghost" @click="goAiSettings">
          <Icon name="key" :size="15" /> 配置 AI 接口
        </button>
      </div>
      <p class="copyright">Designed for Classroom · 大屏常驻版</p>
    </section>

      </div>
    </MotionPanes>

    <!-- 使用帮助弹窗 -->
    <Transition name="fade">
      <div v-if="helpOpen" class="modal-mask help-mask" @click="helpOpen = false">
        <div class="modal help-modal" @click.stop>
          <h3>使用帮助与 AI 指令示例</h3>
          <p class="help-sub">无论是否填入 API Key，在「AI 助手」里用自然语言说下面的话，都能直接驱动大屏工具：</p>
          <ul class="help-list">
            <li><b>课堂计时</b>：「帮我倒计时 5 分钟」「正计时开始」「暂停计时」「取消计时」</li>
            <li><b>随机点名</b>：「随机点名」「抽 3 位同学回答问题」（默认不重复抽取，可在点名工具里改名单）</li>
            <li><b>小组激励</b>：「给第三组加 2 分」「第一组扣 1 分」</li>
            <li><b>大屏广播</b>：「全屏广播：请大家保持安静开始自习」（或点工具箱「大字广播」）</li>
            <li><b>主题外观</b>：「切换到深色模式」「切换为浅色模式」</li>
            <li><b>资料整理</b>：「出 10 道异分母分数题」「写一份期末考试通知」「今天有什么课」「今天天气怎么样」</li>
            <li><b>文件联动</b>：在「文件」页上传 Word/文本/图片，预览时点击「问 AI 总结」即可自动发送给 AI 分析</li>
          </ul>
          <p class="help-sub" style="margin-top:12px">提示：在「工具箱」里随机点名、计时器、白板、广播等都支持全屏展示；「悬浮置顶小窗」可在批注课件时置顶显示时钟与快捷点名（需 Chrome / Edge）。</p>
          <button class="btn btn-primary btn-block" style="margin-top:16px" @click="helpOpen = false">我知道了</button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { reactive, ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import Icon from '../components/Icon.vue'
import AiAvatar from '../components/AiAvatar.vue'
import MotionComp from '../motion/MotionComp.vue'
import MotionPanes from '../components/motion/MotionPanes.vue'
import { useToast } from '../composables/useToast.js'
import { useSettings, AI_PRESETS } from '../composables/useSettings.js'
import { useRollCall } from '../composables/useRollCall.js'
import { useScoreboard } from '../composables/useScoreboard.js'
import { useSchedule } from '../composables/useSchedule.js'
import { useTimer } from '../composables/useTimer.js'
import { testAiConnection, fetchRemoteModelCatalog } from '../services/ai.js'
import { resolveEffortLevels, carryEffortId } from '../services/efforts.js'
import { onOpenSettingsSection, consumeSettingsSection } from '../services/toolBus.js'
import { speak } from '../services/sound.js'
import { isQWeatherConfigured, testQWeatherConnection, generateEd25519KeyPair, clearWeatherCache } from '../services/weather.js'

const props = defineProps({
  theme: String,
  uiScale: { type: Number, default: 1 },
})
const emit = defineEmits(['set-theme', 'set-scale'])
const { toast } = useToast()
const { settings, isAiConfigured, modelOptions, applyPreset } = useSettings()

/* ---------- AI 助手自定义头像 ---------- */
const avatarInput = ref(null)
function compressAvatar(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      try {
        const S = 192
        const canvas = document.createElement('canvas')
        canvas.width = S
        canvas.height = S
        const ctx = canvas.getContext('2d')
        const side = Math.min(img.width, img.height)
        const sx = (img.width - side) / 2
        const sy = (img.height - side) / 2
        ctx.drawImage(img, sx, sy, side, side, 0, 0, S, S)
        const webp = canvas.toDataURL('image/webp', 0.88)
        resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png'))
      } catch (err) {
        reject(err)
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('image load failed'))
    }
    img.src = url
  })
}
async function onAvatarPicked(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file) return
  if (!/^image\//.test(file.type)) {
    toast('请选择图片文件', 'warning')
    return
  }
  if (file.size > 8 * 1024 * 1024) {
    toast('图片过大，请选择 8MB 以内的图片', 'warning')
    return
  }
  try {
    settings.ai.avatar = await compressAvatar(file)
    toast('AI 助手头像已更新', 'success')
  } catch {
    toast('图片处理失败，请换一张图片试试', 'error')
  }
}
function resetAvatar() {
  settings.ai.avatar = ''
  toast('已恢复默认机器人头像', 'success')
}

/* ---------- 组件库接入：方向页签 / 液态分段栏 / 档位滑块 ---------- */
const settingsTabs = [
  { label: 'AI 模型', icon: '<i class="bi bi-stars" aria-hidden="true"></i>' },
  { label: '天气接口', icon: '<i class="bi bi-cloud-sun-fill" aria-hidden="true"></i>' },
  { label: '通用设置', icon: '<i class="bi bi-gear-fill" aria-hidden="true"></i>' },
]
const activeTab = ref(0)

/* 主题：液态分段栏（浅色 / 深色 / 跟随系统），图标使用 Bootstrap Icons */
const THEMES = ['light', 'dark', 'auto']
const themePatches = [
  { sel: '.ls-btn', index: 0, html: '<i class="bi bi-sun-fill" aria-hidden="true"></i><span>浅色</span>' },
  { sel: '.ls-btn', index: 1, html: '<i class="bi bi-moon-stars-fill" aria-hidden="true"></i><span>深色</span>' },
  { sel: '.ls-btn', index: 2, html: '<i class="bi bi-circle-half" aria-hidden="true"></i><span>跟随系统</span>' },
]
let themeSegRoot = null
function themeIndex() {
  const i = THEMES.indexOf(props.theme)
  return i < 0 ? 0 : i
}
function onThemeSegReady(root) {
  themeSegRoot = root
  if (typeof root.lsGo === 'function') root.lsGo(themeIndex(), false)
}
function onThemeSegment(index) {
  const id = THEMES[index]
  if (id && id !== props.theme) emit('set-theme', id)
}
watch(() => props.theme, () => {
  if (themeSegRoot && typeof themeSegRoot.lsGo === 'function') themeSegRoot.lsGo(themeIndex(), false)
})

/* 主按钮风格：液态玻璃 / 纯色。写入 settings.general.btnStyle，
   由 useSettings 同步到 <html data-btn-style>，再由 CSS 变量切换 .btn-primary 外观 */
const btnStyleOptions = [
  { id: 'glass', label: '液态玻璃', icon: 'droplet-fill' },
  { id: 'solid', label: '纯色', icon: 'square-fill' },
]
function setBtnStyle(id) {
  if (settings.general.btnStyle === id) return
  settings.general.btnStyle = id
  toast(id === 'solid' ? '主按钮已切换为纯色风格' : '主按钮已切换为液态玻璃风格')
}

/* 界面缩放：档位滑块（80% ~ 120% 五档） */
const SCALE_VALUES = [0.8, 0.9, 1, 1.1, 1.2]
const scalePatches = [
  ...['80%', '90%', '100%', '110%', '120%'].map((label, index) => ({ sel: '.ns-labels span', index, text: label })),
  { sel: 'input', attr: { 'aria-label': '界面缩放' } },
]
let scaleRoot = null
function scaleIndex() {
  let best = 0
  SCALE_VALUES.forEach((v, i) => {
    if (Math.abs(v - props.uiScale) < Math.abs(SCALE_VALUES[best] - props.uiScale)) best = i
  })
  return best
}
function onScaleReady(root) {
  scaleRoot = root
  const input = root.querySelector('input')
  if (!input) return
  input.addEventListener('input', () => {
    const v = SCALE_VALUES[Number(input.value)]
    if (v && v !== props.uiScale) emit('set-scale', v)
  })
  if (typeof root.nsSet === 'function') root.nsSet(scaleIndex())
}
watch(() => props.uiScale, () => {
  if (scaleRoot && typeof scaleRoot.nsSet === 'function') scaleRoot.nsSet(scaleIndex())
})

const showKey = ref(false)
const testing = ref(false)
const testResult = ref(null)
const aiCardRef = ref(null)
const aiFlash = ref(false)
const helpOpen = ref(false)

function selectPreset(id) {
  applyPreset(id)
  remoteModelIds.value = []
  testResult.value = null
  toast('已切换服务商为 ' + (AI_PRESETS.find((p) => p.id === id)?.name || id))
}

function focusAiSection() {
  activeTab.value = 0
  aiFlash.value = true
  nextTick(() => {
    if (aiCardRef.value) aiCardRef.value.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
  setTimeout(() => { aiFlash.value = false }, 2200)
}
function goAiSettings() {
  focusAiSection()
}

/* ---------- 和风天气接口配置 ---------- */
const weatherCardRef = ref(null)
const weatherFlash = ref(false)
const showWeatherKey = ref(false)
const weatherTesting = ref(false)
const weatherTestResult = ref(null)
const generatedPublicKey = ref('')
const genKeyBusy = ref(false)

function focusWeatherSection() {
  activeTab.value = 1
  weatherFlash.value = true
  nextTick(() => {
    if (weatherCardRef.value) weatherCardRef.value.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
  setTimeout(() => { weatherFlash.value = false }, 2200)
}

async function genJwtKeyPair() {
  genKeyBusy.value = true
  try {
    const pair = await generateEd25519KeyPair()
    settings.weather.jwt.privateKey = pair.privateKey
    generatedPublicKey.value = pair.publicKey
    toast('密钥对已在本机生成！请复制公钥到和风控制台创建 JWT 凭据', 'success', 4500)
  } catch (e) {
    toast(e?.message || '生成密钥失败', 'error', 3600)
  } finally {
    genKeyBusy.value = false
  }
}

async function copyPublicKey() {
  if (!generatedPublicKey.value) return
  try {
    await navigator.clipboard.writeText(generatedPublicKey.value)
    toast('公钥已复制，请到控制台「项目管理 → 添加凭据 → JSON Web Token」粘贴', 'success', 4000)
  } catch {
    toast('自动复制失败，请选中上方公钥文本手动复制（Ctrl+C）', 'info', 3600)
  }
}

async function runWeatherTest() {
  weatherTesting.value = true
  weatherTestResult.value = null
  try {
    const res = await testQWeatherConnection()
    weatherTestResult.value = { ok: true, fullName: res.fullName, temp: res.temp, text: res.text, humidity: res.humidity, latency: res.latencyMs, authType: res.authType }
    clearWeatherCache()
    toast('和风天气接口连接成功，主页已启用和风实时数据！', 'success', 3600)
  } catch (e) {
    if (e?.name !== 'AbortError') weatherTestResult.value = { ok: false, message: e?.message || String(e) }
  } finally {
    weatherTesting.value = false
  }
}

const remoteModelIds = ref(Array.isArray(settings.ai.remoteModels) ? [...settings.ai.remoteModels] : [])
const fetchingModels = ref(false)
const mergedModelIds = computed(() => {
  const set = new Set([...modelOptions.value.map((m) => m.id), ...remoteModelIds.value])
  return [...set]
})
const remoteModelList = computed(() => {
  const ids = Array.isArray(settings.ai.remoteModels) ? settings.ai.remoteModels : []
  const catalog = settings.ai.modelCatalog || {}
  return ids.map((id) => {
    const entry = catalog[id]
    const hasUpstreamTiers = !!(entry && Array.isArray(entry.efforts) && entry.efforts.length)
    const tiers = resolveEffortLevels(id, null, entry)
    return {
      id,
      tiers,
      hasUpstreamTiers,
      tierText: tiers.map((t) => t.name).join(' / '),
    }
  })
})
const modelsFetchedTime = computed(() => {
  const ts = Number(settings.ai.modelsFetchedAt) || 0
  if (!ts) return ''
  const d = new Date(ts)
  const now = new Date()
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return d.toDateString() === now.toDateString() ? `今天 ${hm}` : `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`
})
function pickRemoteModel(m) {
  if (!m) return
  const changed = settings.ai.model !== m.id
  settings.ai.model = m.id
  const ids = m.tiers.map((t) => t.id)
  if (ids.length && !ids.includes(settings.ai.effort)) {
    settings.ai.effort = carryEffortId(settings.ai.effort, m.tiers)
  }
  if (changed) toast(`已选择上游模型「${m.id}」`, 'success')
}

async function loadModels() {
  if (!settings.ai.baseUrl.trim()) {
    toast('请先填写接口地址 Base URL', 'error')
    return
  }
  fetchingModels.value = true
  try {
    const { ids, catalog } = await fetchRemoteModelCatalog()
    remoteModelIds.value = ids
    settings.ai.remoteModels = ids
    const entries = Object.entries(catalog)
    if (!settings.ai.modelCatalog || typeof settings.ai.modelCatalog !== 'object') settings.ai.modelCatalog = {}
    const nextCatalog = { ...settings.ai.modelCatalog }
    // 上游返回的每个模型都写入目录；未提供档位元数据的模型仅记录来源
    for (const id of ids) {
      if (catalog[id]) nextCatalog[id] = catalog[id]
      else if (!nextCatalog[id]) nextCatalog[id] = { source: 'upstream', updatedAt: Date.now() }
    }
    for (const [mid, info] of entries) nextCatalog[mid] = info
    settings.ai.modelCatalog = nextCatalog
    settings.ai.modelsFetchedAt = Date.now()
    // 拉取到可用模型后，如果当前仍是内置演示模型或不在上游列表内，自动切到第一个上游模型
    if (ids.length && !ids.includes(settings.ai.model)) {
      settings.ai.model = ids[0]
    }
    if (ids.length) {
      toast(
        entries.length
          ? `已拉取 ${ids.length} 个上游模型，其中 ${entries.length} 个含思考档位`
          : '已拉取 ' + ids.length + ' 个上游模型，可在下方列表选用',
        'success',
        3200,
      )
    } else toast('上游未返回可用模型，可直接手动输入模型 ID')
  } catch (e) {
    toast(e?.message || '获取模型列表失败', 'error', 4000)
  } finally {
    fetchingModels.value = false
  }
}

async function runTest() {
  if (!settings.ai.baseUrl.trim()) {
    testResult.value = { ok: false, message: '请填写接口地址 Base URL' }
    return
  }
  if (!settings.ai.apiKey.trim() && settings.ai.preset !== 'ollama') {
    testResult.value = { ok: false, message: '请先填写该服务商的 API Key（或切换到本地 Ollama 免 Key 模式）' }
    return
  }
  testing.value = true
  testResult.value = null
  try {
    const res = await testAiConnection()
    testResult.value = { ok: true, model: res.model, latency: res.latencyMs, reply: res.reply }
    toast('AI 接口连接成功！', 'success')
  } catch (e) {
    if (e?.name !== 'AbortError') testResult.value = { ok: false, message: e?.message || String(e) }
  } finally {
    testing.value = false
  }
}

const toggleMeta = [
  { key: 'sound', label: '课堂提示音与铃声', desc: '点名滚动音效、加分音效与倒计时到点铃声', icon: 'volume', bg: 'rgba(48,209,88,0.14)', color: '#30d158' },
  { key: 'tts', label: 'AI 回答自动朗读', desc: '每次 AI 回复完成后自动用语音念出来', icon: 'sparkles', bg: 'rgba(10,132,255,0.13)', color: '#0a84ff' },
  { key: 'notify', label: '桌面系统通知', desc: '计时结束时向 Windows 桌面推送系统通知', icon: 'bell', bg: 'rgba(255,159,10,0.15)', color: '#ff9f0a' },
  { key: 'reduceMotion', label: '减弱动态效果', desc: '降低动画与模糊强度，投影更省电流畅', icon: 'wand', bg: 'rgba(191,90,242,0.14)', color: '#bf5af2' },
]
const toggles = toggleMeta

async function toggleGeneral(key) {
  if (key === 'notify' && !settings.general.notify) {
    if (!('Notification' in window)) {
      toast('当前浏览器不支持系统通知，计时结束时将使用页面大屏提醒与铃声', 'info', 3500)
      return
    }
    if (Notification.permission !== 'granted') {
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') {
        settings.general.notify = false
        toast('浏览器通知权限未授予，可在浏览器地址栏权限设置中开启', 'info', 3600)
        return
      }
    }
  }
  settings.general[key] = !settings.general[key]
  const tips = {
    sound: ['已开启课堂提示音与铃声', '已静音所有课堂提示音'],
    tts: ['已开启 AI 语音朗读', '已关闭自动朗读（仍可点击单条消息喇叭）'],
    notify: ['已开启桌面系统通知', '已关闭桌面系统通知（保留窗口内提醒）'],
    reduceMotion: ['已减弱动态效果', '已恢复完整动效'],
  }
  toast(settings.general[key] ? tips[key][0] : tips[key][1])
}

function enterFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => toast('请使用键盘 F11 进入全屏'))
  } else {
    document.exitFullscreen?.()
  }
}

/* 悬浮置顶小窗（Document Picture-in-Picture，Chrome/Edge 116+） */
let pipWindow = null
let pipTimer = null
function openFloatingWindow() {
  if (!('documentPictureInPicture' in window)) {
    toast('当前浏览器不支持置顶悬浮窗（Chrome / Edge 116+ 支持），可先使用「全屏投屏」', 'info', 4200)
    return
  }
  if (pipWindow && !pipWindow.closed) {
    pipWindow.focus()
    return
  }
  window.documentPictureInPicture.requestWindow({ width: 380, height: 460 }).then((win) => {
    pipWindow = win
    win.document.title = '班级助手 · 置顶小窗'
    win.document.body.innerHTML = `
      <style>
        body { margin:0; font-family: 'HarmonyOS Sans', 'HarmonyOS Sans SC', system-ui, 'Microsoft YaHei', sans-serif; background: linear-gradient(165deg,#0f1f3d,#091426); color:#fff; height:100vh; display:flex; flex-direction:column; align-items:center; padding:22px 18px; box-sizing:border-box; user-select:none; }
        .clock { font-size:52px; font-weight:800; letter-spacing:-0.02em; font-variant-numeric:tabular-nums; }
        .timer { margin-top:10px; font-size:24px; font-weight:700; color:#64d2ff; font-variant-numeric:tabular-nums; min-height:30px; }
        .sep { width:100%; height:1px; background:rgba(255,255,255,.12); margin:18px 0; }
        .label { font-size: var(--fs-lg); opacity:.7; margin-bottom:12px; align-self:flex-start; }
        .btn { border:none; cursor:pointer; font-weight:700; border-radius:14px; padding:12px 18px; font-size: var(--fs-2xl); background:linear-gradient(135deg,#309cff,#0a84ff); color:#fff; width:100%; }
        .btn2 { margin-top:10px; background:rgba(255,255,255,.12); font-size: var(--fs-lg); padding:10px; }
        .roll { margin-top:18px; text-align:center; min-height:80px; }
        .roll b { display:block; font-size:34px; color:#ffd60a; }
        .roll span { font-size:15px; opacity:.85; }
      </style>
      <div class="clock" id="c">--:--</div>
      <div class="timer" id="t"></div>
      <div class="sep"></div>
      <div class="label">课堂快捷工具（实时同步大屏工具箱）</div>
      <button class="btn" id="rollBtn">🎲 随机点名一位</button>
      <button class="btn btn2" id="timerBtn">⏱ 3 分钟倒计时</button>
      <div class="roll" id="r"></div>
    `
    const rollBtn = win.document.getElementById('rollBtn')
    const rollBox = win.document.getElementById('r')
    const { pickRandom } = useRollCall()
    rollBtn.onclick = () => {
      const res = pickRandom(1)
      const s = res.students[0]
      if (s) rollBox.innerHTML = '<b>' + s.num + ' 号 · ' + s.name + '</b><span>请回答课堂问题</span>'
    }
    const timer = useTimer()
    win.document.getElementById('timerBtn').onclick = () => timer.startCountdown(180)
    const update = () => {
      if (win.closed) { clearInterval(pipTimer); pipTimer = null; return }
      const d = new Date()
      win.document.getElementById('c').textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0')
      const tEl = win.document.getElementById('t')
      if (timer.active.value) {
        const sec = timer.mode.value === 'countdown' ? timer.remainingSec.value : timer.elapsedSec.value
        tEl.textContent = (timer.mode.value === 'countdown' ? '⏱ 倒计时 ' : '⏱ 计时 ') + timer.formatSeconds(sec) + (timer.running.value ? '' : '（暂停）')
      } else tEl.textContent = ''
    }
    update()
    pipTimer = setInterval(update, 500)
    win.addEventListener('pagehide', () => { clearInterval(pipTimer); pipTimer = null })
    toast('已打开悬浮置顶小窗', 'success')
  }).catch(() => toast('未能打开悬浮窗，权限可能被浏览器拦截', 'error'))
}

/* 存储与备份 */
const storageText = ref('正在计算…')
const storagePct = ref(2)
const importInputRef = ref(null)

async function refreshStorageInfo() {
  let localBytes = 0
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      localBytes += (k.length + (localStorage.getItem(k) || '').length) * 2
    }
  } catch {}
  let quota = 0
  let totalUsage = localBytes
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate()
      totalUsage = Math.max(est.usage || 0, localBytes)
      quota = est.quota || 0
    }
  } catch {}
  const mb = totalUsage / (1024 * 1024)
  storageText.value = mb >= 1024 ? (mb / 1024).toFixed(2) + ' GB' : mb.toFixed(mb < 10 ? 1 : 0) + ' MB'
  storagePct.value = quota ? Math.max(1, Math.min(100, (totalUsage / quota) * 100)) : 2
}

function clearCache() {
  try {
    const toDel = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith('aitab-weather-cache:')) toDel.push(k)
    }
    toDel.forEach((k) => localStorage.removeItem(k))
    toast('已清理 ' + toDel.length + ' 项临时缓存（文件、名单与聊天记录均已保留）', 'success', 3000)
    refreshStorageInfo()
  } catch {
    toast('缓存清理失败', 'error')
  }
}

function exportBackup() {
  const roll = useRollCall()
  const score = useScoreboard()
  const sched = useSchedule()
  const payload = {
    app: 'aitab-class-toolbox',
    version: '1.1.0',
    exportedAt: new Date().toISOString(),
    settings: JSON.parse(JSON.stringify(settings)),
    roster: JSON.parse(JSON.stringify(roll.roster.value)),
    scoreboard: JSON.parse(JSON.stringify(score.groups.value)),
    schedule: JSON.parse(JSON.stringify(sched.schedule.value)),
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = '班级AI工具箱备份-' + new Date().toISOString().slice(0, 10) + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
  toast('班级数据备份已导出（含名单、积分、课表与 AI 配置）', 'success', 3200)
}

function triggerImport() {
  importInputRef.value?.click()
}
async function importBackup(e) {
  const file = e.target.files?.[0]
  if (!file) return
  try {
    const json = JSON.parse(await file.text())
    if (!json || json.app !== 'aitab-class-toolbox') throw new Error('不是本工具箱的备份文件')
    if (json.settings) {
      const clean = { ...json.settings }
      localStorage.setItem('aitab-settings-v1', JSON.stringify(clean))
    }
    if (json.roster) {
      const r = useRollCall()
      r.roster.value = json.roster
      r.resetHistory()
    }
    if (json.schedule) {
      const s = useSchedule()
      Object.assign(s.schedule.value, json.schedule)
    }
    if (json.scoreboard) {
      const sc = useScoreboard()
      sc.groups.value = json.scoreboard
    }
    toast('备份已恢复，正在刷新界面…', 'success')
    setTimeout(() => location.reload(), 800)
  } catch (err) {
    toast('导入失败：' + (err?.message || '文件格式不正确'), 'error', 4000)
  } finally {
    e.target.value = ''
  }
}

let offSection = null
onMounted(() => {
  refreshStorageInfo()
  const sec = consumeSettingsSection()
  if (sec === 'ai') focusAiSection()
  else if (sec === 'weather') focusWeatherSection()
  offSection = onOpenSettingsSection((s) => { if (s === 'ai') focusAiSection(); else if (s === 'weather') focusWeatherSection() })
})
onBeforeUnmount(() => {
  offSection && offSection()
  if (pipWindow && !pipWindow.closed) { try { pipWindow.close() } catch {} }
})
</script>

<style scoped>
.set-card {
  margin-top: 14px;
  padding: 15px 16px;
}
.set-title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: var(--fs-lg);
  font-weight: 700;
  color: var(--text-1);
  margin-bottom: 12px;
}
.ai-config {
  transition: box-shadow 0.4s ease, border-color 0.3s ease;
}
.ai-config.flash {
  box-shadow: 0 0 0 3px var(--accent), var(--glass-shadow);
  border-color: var(--accent);
}
.ai-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.ai-state-pill {
  font-size: var(--fs-sm);
  font-weight: 600;
  padding: 4px 9px;
  border-radius: 999px;
  background: rgba(255, 159, 10, 0.14);
  color: var(--orange);
  white-space: nowrap;
}
.ai-state-pill.on {
  background: rgba(48, 209, 88, 0.15);
  color: var(--green);
}
.ai-sub-desc {
  font-size: var(--fs-md);
  color: var(--text-3);
  margin-top: 8px;
  line-height: 1.5;
}
.avatar-setting {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 12px;
  padding: 10px;
  border-radius: 14px;
  background: var(--inset);
  border: 1px solid var(--glass-border);
}
.avatar-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}
.avatar-tip {
  font-size: var(--fs-sm);
  line-height: 1.4;
  color: var(--text-3);
}
.avatar-actions {
  display: flex;
  flex-direction: column;
  gap: 5px;
  flex: none;
}
.avatar-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 27px;
  padding: 0 9px;
  border-radius: 9px;
  background: var(--float-bg);
  border: 1px solid var(--glass-border);
  color: var(--text-2);
  font: 600 var(--fs-sm)/1 var(--font-sans, system-ui);
  white-space: nowrap;
  transition: transform var(--dur-2) var(--ease-apple), opacity var(--dur-2) var(--ease-apple);
}
.avatar-btn:hover {
  color: var(--accent);
  background: var(--accent-soft);
}
.avatar-file { display: none; }
.preset-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 12px;
  margin-bottom: 12px;
}
.preset-chip {
  padding: 6px 11px;
  border-radius: 999px;
  background: var(--inset);
  font-size: var(--fs-md);
  font-weight: 600;
  color: var(--text-2);
  transition: transform var(--dur-2) var(--ease-apple), opacity var(--dur-2) var(--ease-apple);
}
.preset-chip.active {
  background: var(--accent-soft);
  color: var(--accent);
  box-shadow: inset 0 0 0 1.5px var(--accent);
}
.field-group {
  margin-top: 10px;
}
.field-label {
  display: block;
  font-size: var(--fs-md);
  font-weight: 600;
  color: var(--text-2);
  margin-bottom: 6px;
}
.key-wrap {
  position: relative;
}
.key-wrap .form-input {
  padding-right: 40px;
}
.eye-btn {
  position: absolute;
  right: 6px;
  top: 4px;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
}
.eye-btn:hover { color: var(--accent); background: var(--inset); }
.model-input-row {
  display: flex;
  gap: 8px;
}
.model-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 6px;
}
.model-label-row .field-label { margin-bottom: 0; }
.pull-models-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--accent) 32%, transparent);
  background: var(--accent-soft);
  color: var(--accent);
  font: 650 var(--fs-sm)/1 var(--font-sans, system-ui);
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.18s ease, border-color 0.18s ease, opacity 0.18s ease;
}
.pull-models-btn:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 20%, transparent);
  border-color: color-mix(in srgb, var(--accent) 55%, transparent);
}
.pull-models-btn:disabled {
  opacity: 0.6;
  cursor: default;
}
.pull-models-btn :deep(.bi) {
  display: inline-flex;
  align-items: center;
}
.pull-models-btn:disabled :deep(.bi) {
  animation: pull-spin 0.9s linear infinite;
}
@keyframes pull-spin {
  to { transform: rotate(360deg); }
}
.remote-models {
  margin-top: 9px;
  border-radius: 12px;
  background: var(--inset);
  border: 1px solid var(--border-soft, rgba(120, 120, 128, 0.14));
  padding: 9px 10px;
}
.remote-models.empty {
  padding: 10px 11px;
}
.rm-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font: 600 var(--fs-sm)/1.3 var(--font-sans, system-ui);
  color: var(--text-2);
  margin-bottom: 7px;
}
.rm-head b {
  color: var(--accent);
  font-weight: 800;
}
.rm-time {
  flex: none;
  font-weight: 500;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.rm-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-height: 214px;
  overflow-y: auto;
  padding-right: 2px;
}
.rm-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 9px;
  border-radius: 9px;
  border: 1px solid transparent;
  background: var(--card-solid, rgba(255, 255, 255, 0.72));
  color: var(--text-1);
  text-align: left;
  cursor: pointer;
  font-family: var(--font-sans, system-ui);
  transition: border-color 0.16s ease, background 0.16s ease;
}
.rm-chip:hover {
  border-color: color-mix(in srgb, var(--accent) 32%, transparent);
}
.rm-chip.active {
  border-color: color-mix(in srgb, var(--accent) 55%, transparent);
  background: var(--accent-soft);
}
.rm-name {
  flex: 1;
  min-width: 0;
  font: 600 var(--fs-md)/1.35 var(--font-sans, system-ui);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rm-tier {
  flex: none;
  font: 500 var(--fs-2xs)/1.3 var(--font-sans, system-ui);
  color: var(--text-3);
  white-space: nowrap;
  max-width: 150px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rm-chip.active .rm-tier { color: var(--accent); }
.rm-tier.fallback { opacity: 0.75; }
.rm-empty {
  display: flex;
  align-items: center;
  gap: 7px;
  font: 500 var(--fs-sm)/1.5 var(--font-sans, system-ui);
  color: var(--text-3);
}
.rm-empty :deep(.bi) { flex: none; color: var(--text-3); }
.btn-sm {
  height: 40px;
  padding: 0 12px;
  font-size: var(--fs-md);
  flex: none;
}
.temp-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.range-slider {
  width: 100%;
  margin-top: 10px;
  accent-color: var(--accent);
  cursor: pointer;
}
.ai-btns {
  display: flex;
  gap: 8px;
  margin-top: 14px;
}
.test-result {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  font-size: var(--fs-md);
  line-height: 1.5;
}
.test-result.ok {
  background: rgba(48, 209, 88, 0.13);
  color: #1d8a3e;
}
[data-theme='dark'] .test-result.ok { color: #4be077; }
.test-result.err {
  background: rgba(255, 59, 48, 0.12);
  color: var(--red);
}
.tr-reply { margin-top: 4px; font-size: var(--fs-md); opacity: 0.9; word-break: break-word; }
.tr-err-msg { margin-top: 4px; font-size: var(--fs-md); word-break: break-word; }
.key-hint {
  font-size: var(--fs-sm);
  color: var(--text-3);
  line-height: 1.6;
  margin-top: 10px;
}
.key-hint a { color: var(--accent); text-decoration: none; }
.theme-row { display: flex; gap: 9px; }
.theme-pill {
  flex: 1;
  height: 46px;
  border-radius: 14px;
  background: var(--inset);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  font-size: var(--fs-lg);
  font-weight: 600;
  color: var(--text-2);
  position: relative;
  transition: transform var(--dur-3) var(--ease-apple), opacity var(--dur-3) var(--ease-apple);
}
.theme-pill:hover { color: var(--text-1); }
.theme-pill.active {
  background: var(--accent-soft);
  color: var(--accent);
  box-shadow: inset 0 0 0 1.5px var(--accent);
}
.theme-check {
  position: absolute;
  top: -6px;
  right: -6px;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  background: var(--accent);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 6px rgba(10, 132, 255, 0.4);
}
.scale-head { display: flex; align-items: center; justify-content: space-between; }
.scale-val {
  font-size: var(--fs-md);
  font-weight: 700;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 3px 9px;
  border-radius: 999px;
  font-variant-numeric: tabular-nums;
}
.scale-row { display: flex; gap: 9px; margin-top: 12px; }
.scale-pill {
  flex: 1;
  height: 40px;
  border-radius: 12px;
  background: var(--inset);
  font-size: var(--fs-lg);
  font-weight: 600;
  color: var(--text-2);
  transition: transform var(--dur-3) var(--ease-apple), opacity var(--dur-3) var(--ease-apple);
}
.scale-pill:hover { color: var(--text-1); }
.scale-pill.active {
  background: var(--accent-soft);
  color: var(--accent);
  box-shadow: inset 0 0 0 1.5px var(--accent);
}
.scale-hint { font-size: var(--fs-sm); color: var(--text-3); margin-top: 9px; line-height: 1.5; }
.class-row { display: flex; gap: 10px; }
.set-row { display: flex; align-items: center; gap: 12px; padding: 10px 0; }
.set-row + .set-row { border-top: 1px solid var(--line); }
.set-icon { width: 38px; height: 38px; border-radius: 12px; display: flex; align-items: center; justify-content: center; flex: none; }
.set-text { flex: 1; display: flex; flex-direction: column; gap: 2px; }
.set-text b { font-size: var(--fs-xl); }
.set-text span { font-size: var(--fs-md); color: var(--text-3); }
.screen-btns { display: flex; gap: 8px; margin-top: 12px; }
.cache-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.cache-row b { display: block; font-size: var(--fs-xl); }
.cache-row span { display: block; font-size: var(--fs-md); color: var(--text-3); margin-top: 2px; }
.cache-row .btn { height: 32px; font-size: var(--fs-lg); }
.mini-bar { height: 6px; border-radius: 999px; background: var(--inset); margin-top: 12px; overflow: hidden; }
.mini-bar span {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--accent), var(--teal));
  transition: width 0.5s cubic-bezier(0.22, 1, 0.36, 1);
}
.about { display: flex; flex-direction: column; align-items: center; padding: 24px 16px 20px; }
.about h3 { margin-top: 12px; font-size: var(--fs-2xl); font-weight: 700; }
.version { font-size: var(--fs-md); color: var(--text-3); margin-top: 4px; }
.about-btns { display: flex; gap: 9px; margin-top: 16px; }
.copyright { margin-top: 14px; font-size: var(--fs-sm); color: var(--text-3); letter-spacing: 0.06em; }
.help-mask { position: fixed; z-index: 100; }
.help-modal { padding: 20px; }
.help-modal h3 { font-size: var(--fs-2xl); font-weight: 700; }
.help-sub { font-size: var(--fs-md); color: var(--text-2); line-height: 1.6; margin-top: 8px; }
.help-list { margin-top: 10px; display: flex; flex-direction: column; gap: 8px; padding-left: 16px; }
.help-list li { font-size: var(--fs-md); line-height: 1.55; color: var(--text-2); list-style-type: disc; }
.help-list b { color: var(--text-1); }
.fade-enter-active, .fade-leave-active { transition: opacity 0.2s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
.qweather-link { font-size: var(--fs-sm); color: var(--accent); text-decoration: none; }
.field-tip { font-size: var(--fs-sm); color: var(--text-3); margin-top: 6px; line-height: 1.5; }
.mt6 { margin-top: 6px; }
.mono-input { font-family: var(--font-sans); font-size: var(--fs-sm); letter-spacing: 0.01em; }
.pubkey-box { padding: 10px; border-radius: 12px; background: rgba(48, 209, 88, 0.09); border: 1px dashed rgba(48, 209, 88, 0.4); }
</style>
