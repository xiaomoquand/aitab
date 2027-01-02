<template>
  <div class="view settings-view">
    <div class="page-head">
      <BlurText class="page-title" tag="h2" text="设置" />
      <p class="page-sub">接入大模型与个性化你的班级大屏工具箱</p>
    </div>

    <MotionPanes v-model="activeTab" :tabs="settingsTabs" class="settings-tabs">
      <!-- ================= AI 大模型服务 ================= -->
      <section ref="aiCardRef" class="card set-card" :class="{ flash: aiFlash }">
        <div class="set-head">
          <p class="section-title"><Icon name="sparkles" :size="16" /> AI 大模型服务</p>
          <span class="state-pill" :class="{ on: isAiConfigured }">{{ isAiConfigured ? '已接入在线大模型' : '当前使用本地智能' }}</span>
        </div>
        <p class="set-desc">配置后 AI 助手将获得真实大模型问答、流式输出、图片识别与工具调用能力</p>

        <!-- AI 助手自定义头像：自动裁切居中正方形并压缩为 dataURL 存本机 -->
        <div class="avatar-setting">
          <AiAvatar :size="48" />
          <div class="avatar-meta">
            <span class="ui-label">AI 助手头像</span>
            <span class="ui-hint">{{ settings.ai.avatar ? '已使用自定义头像，仅保存在本机浏览器' : '默认显示渐变机器人图标，可上传图片自定义' }}</span>
          </div>
          <div class="avatar-actions">
            <UiButton size="sm" @click="avatarInput?.click()">
              <template #icon><Icon name="image" :size="13" /></template>
              {{ settings.ai.avatar ? '更换头像' : '上传头像' }}
            </UiButton>
            <UiButton v-if="settings.ai.avatar" size="sm" @click="resetAvatar">
              <template #icon><Icon name="refresh" :size="12" /></template>
              恢复默认
            </UiButton>
          </div>
          <input ref="avatarInput" class="avatar-file" type="file" accept="image/*" @change="onAvatarPicked" />
        </div>

        <!-- 服务商预设 -->
        <div class="chips">
          <button
            v-for="p in AI_PRESETS"
            :key="p.id"
            class="chip tint"
            :class="{ active: settings.ai.preset === p.id }"
            @click="selectPreset(p.id)"
          >
            {{ p.id === 'zhipu' ? '智谱 GLM' : p.id === 'siliconflow' ? '硅基流动' : p.id === 'kimi' ? 'Kimi' : p.id === 'qwen' ? '通义千问' : p.id === 'ofm' ? 'Our Free Model' : p.id === 'ollama' ? 'Ollama' : p.id === 'openai' ? 'OpenAI' : p.id === 'custom' ? '自定义' : 'DeepSeek' }}
          </button>
        </div>

        <div class="ui-field">
          <label class="ui-label">接口地址 Base URL</label>
          <input v-model="settings.ai.baseUrl" class="ui-input" placeholder="https://api.deepseek.com" spellcheck="false" />
        </div>

        <div class="ui-field">
          <label class="ui-label">API Key</label>
          <div class="input-trail">
            <input
              v-model="settings.ai.apiKey"
              class="ui-input"
              :type="showKey ? 'text' : 'password'"
              :placeholder="settings.ai.preset === 'ollama' ? '本地 Ollama 无需填写，可留空' : settings.ai.preset === 'ofm' ? '在 Our Free Model 中创建的 API Key（ofm_sk_…）' : 'sk-...（仅保存在本机浏览器）'"
              spellcheck="false"
            />
            <UiIconButton size="sm" :label="showKey ? '隐藏密钥' : '显示密钥'" @click="showKey = !showKey">
              <Icon :name="showKey ? 'eye-off' : 'eye'" :size="15" />
            </UiIconButton>
          </div>
        </div>

        <div class="ui-field">
          <div class="label-row">
            <label class="ui-label">模型名称</label>
            <UiButton size="sm" variant="plain" :disabled="fetchingModels" :loading="fetchingModels" @click="loadModels">
              <template #icon><Icon name="download" :size="13" /></template>
              {{ fetchingModels ? '拉取中…' : '拉取可用列表' }}
            </UiButton>
          </div>
          <input v-model="settings.ai.model" class="ui-input" list="aitab-model-datalist" placeholder="输入或选择模型 ID" spellcheck="false" />
          <datalist id="aitab-model-datalist">
            <option v-for="mid in mergedModelIds" :key="mid" :value="mid" />
          </datalist>

          <!-- 上游可用模型列表：由 /models 拉取，展示每个模型实际返回的思考档位 -->
          <div class="remote-models" :class="{ empty: !remoteModelList.length }">
            <template v-if="remoteModelList.length">
              <div class="rm-head">
                <span>上游可用模型 <b class="num">{{ remoteModelList.length }}</b> 个 · AI 助手显示 <b class="num">{{ visibleModelCount }}</b> 个</span>
                <span class="rm-head-ops">
                  <button type="button" class="rm-op" @click="setAllModelsVisible(true)">全选</button>
                  <button type="button" class="rm-op" @click="setAllModelsVisible(false)">全不选</button>
                  <span v-if="modelsFetchedTime" class="rm-time num">{{ modelsFetchedTime }}</span>
                </span>
              </div>
              <div class="rm-list">
                <div
                  v-for="m in remoteModelList"
                  :key="m.id"
                  class="rm-chip"
                  :class="{ active: settings.ai.model === m.id, off: !isModelVisible(m.id) }"
                  role="button"
                  tabindex="0"
                  :title="`${m.id} · ${m.tierText} · 点击选用`"
                  @click="pickRemoteModel(m)"
                  @keyup.enter="pickRemoteModel(m)"
                >
                  <input
                    type="checkbox"
                    class="rm-check"
                    :checked="isModelVisible(m.id)"
                    :aria-label="`在 AI 助手显示 ${m.id}`"
                    :title="isModelVisible(m.id) ? '已勾选：在 AI 助手模型选择中显示' : '未勾选：不在 AI 助手模型选择中显示'"
                    @click.stop
                    @change="setModelVisible(m.id, $event.target.checked)"
                  />
                  <span class="rm-name truncate">{{ m.id }}</span>
                  <span class="rm-tier truncate" :class="{ fallback: !m.hasUpstreamTiers }">
                    {{ m.hasUpstreamTiers ? `${m.tiers.length}档 · ${m.tierText}` : '未返回档位 · 标准四档' }}
                  </span>
                  <Icon v-if="settings.ai.model === m.id" name="check" :size="12" color="var(--accent-text)" />
                </div>
              </div>
            </template>
            <div v-else class="rm-empty">
              <Icon name="globe" :size="14" />
              <span>{{ modelsFetchedTime ? '上游未返回可用模型，请检查接口地址与密钥' : '点击上方「拉取可用列表」，从上游 /models 接口获取当前可用的模型' }}</span>
            </div>
          </div>
        </div>

        <div class="ui-field">
          <div class="label-row">
            <label class="ui-label">创意温度（越低越严谨）</label>
            <span class="scale-val num">{{ Number(settings.ai.temperature).toFixed(1) }}</span>
          </div>
          <UiSlider v-model="settings.ai.temperature" :min="0" :max="1.5" :step="0.1" label="创意温度" />
        </div>

        <UiButton variant="primary" block :disabled="testing" @click="runTest">
          <template #icon><Icon name="wifi" :size="16" /></template>
          {{ testing ? '正在测试连接…' : '测试连接' }}
        </UiButton>

        <div v-if="testResult" class="test-result" :class="testResult.ok ? 'ok' : 'err'">
          <template v-if="testResult.ok">
            <b><Icon name="check-circle" :size="14" /> 连接成功</b> · {{ testResult.model }} · 延迟 <span class="num">{{ testResult.latency }}ms</span>
            <p class="tr-reply">模型回复：{{ testResult.reply }}</p>
          </template>
          <template v-else>
            <b><Icon name="warning" :size="14" /> 连接未成功</b>
            <p class="tr-err-msg">{{ testResult.message }}</p>
          </template>
        </div>

        <p class="ui-hint key-hint">
          密钥仅保存在当前电脑浏览器中，直连服务商接口（跨域受限时自动走本地转发）。<br />
          免费体验推荐：<a href="https://open.bigmodel.cn/" target="_blank" rel="noopener">智谱开放平台</a> 的 GLM-4-Flash（文本免费）与 GLM-4V-Flash（识图免费）。
        </p>
      </section>

      <!-- ================= 天气接口 ================= -->
      <section ref="weatherCardRef" class="card set-card" :class="{ flash: weatherFlash }">
        <div class="set-head">
          <p class="section-title"><Icon name="cloud-sun" :size="16" /> 天气接口（和风天气）</p>
          <span class="state-pill" :class="{ on: settings.weather.provider === 'qweather' && isQWeatherConfigured() }">
            {{ settings.weather.provider !== 'qweather' ? '备用源 Open-Meteo' : (isQWeatherConfigured() ? '和风接口已配置' : '待填写凭据') }}
          </span>
        </div>
        <p class="set-desc">按和风官方文档接入专属 API Host + API Key 或 JWT（Ed25519）认证，使用最新 /weather/v1 与 GeoAPI 接口</p>

        <div class="chips">
          <button class="chip tint" :class="{ active: settings.weather.provider === 'qweather' }" @click="settings.weather.provider = 'qweather'">和风天气 QWeather</button>
          <button class="chip tint" :class="{ active: settings.weather.provider === 'openmeteo' }" @click="settings.weather.provider = 'openmeteo'">Open-Meteo（免 Key 备用）</button>
        </div>

        <template v-if="settings.weather.provider === 'qweather'">
          <div class="chips">
            <button class="chip tint" :class="{ active: settings.weather.authType === 'apikey' }" @click="settings.weather.authType = 'apikey'">API Key 认证</button>
            <button class="chip tint" :class="{ active: settings.weather.authType === 'jwt' }" @click="settings.weather.authType = 'jwt'">JWT 认证（文档推荐）</button>
          </div>

          <div class="ui-field">
            <div class="label-row">
              <label class="ui-label">API Host（专属接口域名）</label>
              <a class="qweather-link" href="https://console.qweather.com" target="_blank" rel="noopener">打开和风控制台 <Icon name="chevron-right" :size="10" /></a>
            </div>
            <input v-model="settings.weather.apiHost" class="ui-input" placeholder="https://xxxxxxxx.xy.qweatherapi.com" spellcheck="false" />
            <p class="ui-hint">在控制台「设置」中复制你的独立 API Host（公共旧域名 devapi.qweather.com 已逐步停服）。</p>
          </div>

          <div v-if="settings.weather.authType === 'apikey'" class="ui-field">
            <label class="ui-label">API Key（以 X-QW-Api-Key 请求头发送）</label>
            <div class="input-trail">
              <input v-model="settings.weather.apiKey" class="ui-input" :type="showWeatherKey ? 'text' : 'password'" placeholder="粘贴控制台「项目管理」中创建的 API KEY" spellcheck="false" />
              <UiIconButton size="sm" :label="showWeatherKey ? '隐藏密钥' : '显示密钥'" @click="showWeatherKey = !showWeatherKey">
                <Icon :name="showWeatherKey ? 'eye-off' : 'eye'" :size="15" />
              </UiIconButton>
            </div>
          </div>

          <template v-else>
            <div class="ui-field">
              <label class="ui-label">凭据 ID（kid） · 开发者 ID（iss） · 项目 ID（sub）</label>
              <input v-model="settings.weather.jwt.kid" class="ui-input" placeholder="kid：凭据 ID（控制台-项目管理中查看）" spellcheck="false" />
              <input v-model="settings.weather.jwt.iss" class="ui-input" placeholder="iss：开发者 ID（Q 开头 10 位，控制台-设置中查看）" spellcheck="false" />
              <input v-model="settings.weather.jwt.sub" class="ui-input" placeholder="sub：项目 ID（控制台-项目管理中查看）" spellcheck="false" />
            </div>
            <div class="ui-field">
              <label class="ui-label">Ed25519 私钥（PKCS#8 PEM 格式）</label>
              <textarea v-model="settings.weather.jwt.privateKey" class="ui-input mono-input" rows="4" placeholder="-----BEGIN PRIVATE KEY-----&#10;...&#10;-----END PRIVATE KEY-----"></textarea>
              <UiButton block :disabled="genKeyBusy" :loading="genKeyBusy" @click="genJwtKeyPair">
                <template #icon><Icon name="key" :size="14" /></template>
                {{ genKeyBusy ? '正在生成密钥对…' : '一键生成 Ed25519 密钥对（本地生成，无需 OpenSSL）' }}
              </UiButton>
            </div>
            <div v-if="generatedPublicKey" class="ui-field pubkey-box">
              <label class="ui-label">请复制下方公钥，粘贴到和风控制台「添加 JWT 凭据」中</label>
              <textarea class="ui-input mono-input" rows="3" readonly :value="generatedPublicKey" @focus="$event.target.select()"></textarea>
              <UiButton variant="primary" block @click="copyPublicKey">复制公钥到剪贴板</UiButton>
            </div>
          </template>

          <UiButton variant="primary" block :disabled="weatherTesting" @click="runWeatherTest">
            <template #icon><Icon name="wifi" :size="16" /></template>
            {{ weatherTesting ? '正在测试和风接口…' : '测试天气接口' }}
          </UiButton>

          <div v-if="weatherTestResult" class="test-result" :class="weatherTestResult.ok ? 'ok' : 'err'">
            <template v-if="weatherTestResult.ok">
              <b><Icon name="check-circle" :size="14" /> 和风接口连接成功</b> · 延迟 <span class="num">{{ weatherTestResult.latency }}ms</span> · {{ weatherTestResult.authType === 'jwt' ? 'JWT 认证' : 'API Key 认证' }}<br />
              <span>实测 {{ weatherTestResult.fullName }}：{{ weatherTestResult.text }}，{{ weatherTestResult.temp }}°C，湿度 {{ weatherTestResult.humidity }}%</span>
            </template>
            <template v-else>
              <b><Icon name="warning" :size="14" /> 天气接口测试未通过</b>
              <p class="tr-err-msg">{{ weatherTestResult.message }}</p>
            </template>
          </div>
        </template>
        <p v-else class="ui-hint">当前使用免 Key 的 Open-Meteo 气象源；上方天气数据源会自动同步到主页天气卡片与 AI 天气问答。</p>

        <p class="ui-hint key-hint">凭据仅保存在本机浏览器，接口请求不混用多种认证方式；实时天气缓存 10 分钟以节省请求额度。跨域请求会自动通过本地同源服务安全转发。</p>
      </section>

      <!-- ================= 通用设置 ================= -->
      <div class="settings-general">
        <!-- 外观 -->
        <section class="card set-card">
          <p class="section-title"><Icon name="palette" :size="16" /> 外观主题</p>
          <MotionComp
            comp="liquid-segment"
            :patches="themePatches"
            :events="['segment']"
            @ready="onThemeSegReady"
            @segment="onThemeSegment"
          />
        </section>

        <!-- 主按钮风格 -->
        <section class="card set-card">
          <p class="section-title"><Icon name="droplet-fill" :size="16" /> 主按钮风格</p>
          <div class="grid two">
            <button
              v-for="opt in btnStyleOptions"
              :key="opt.id"
              type="button"
              class="choice"
              :class="{ active: settings.general.btnStyle === opt.id }"
              @click="setBtnStyle(opt.id)"
            >
              <Icon :name="opt.icon" :size="15" />
              <span>{{ opt.label }}</span>
              <motion.span class="choice-ind" :animate="{ opacity: settings.general.btnStyle === opt.id ? 1 : 0, scale: settings.general.btnStyle === opt.id ? 1 : 0.5 }" :transition="spring.bouncy" />
            </button>
          </div>
        </section>

        <!-- 界面缩放 -->
        <section class="card set-card">
          <div class="label-row">
            <p class="section-title"><Icon name="monitor" :size="16" /> 界面缩放</p>
            <span class="scale-val num">{{ Math.round(uiScale * 100) }}%</span>
          </div>
          <MotionComp comp="um-notch-slider" :patches="scalePatches" @ready="onScaleReady" />
          <p class="ui-hint">整体放大或缩小界面元素，窗口尺寸保持不变</p>
        </section>

        <!-- 通用 -->
        <section class="card set-card">
          <p class="section-title"><Icon name="gear" :size="16" /> 通用与课堂提醒</p>
          <div class="ui-rows">
            <div v-for="row in toggles" :key="row.key" class="ui-row">
              <span class="ui-row-icon"><Icon :name="row.icon" :size="16" /></span>
              <div class="ui-row-text">
                <b>{{ row.label }}</b>
                <span>{{ row.desc }}</span>
              </div>
              <UiSwitch :model-value="settings.general[row.key]" :label="row.label" @update:model-value="toggleGeneral(row.key)" />
            </div>
          </div>

          <div class="grid two btn-row">
            <UiButton @click="enterFullscreen"><template #icon><Icon name="expand" :size="15" /></template>全屏投屏</UiButton>
            <UiButton @click="openFloatingWindow"><template #icon><Icon name="pin-angle" :size="15" /></template>悬浮置顶小窗</UiButton>
            <UiButton class="sleep-btn" @click="enterPetSleep"><template #icon><Icon name="moon" :size="15" /></template>息屏 · 小黑唤醒</UiButton>
          </div>
        </section>

        <!-- 桌宠（小黑）：工具箱统一托管 + 气泡播报 -->
        <section class="card set-card pet-card">
          <div class="set-head">
            <p class="section-title"><Icon name="chat-dots-fill" :size="16" /> 桌宠 · 小黑</p>
            <span class="state-pill" :class="{ on: pet.running }">{{ petStatusText }}</span>
          </div>
          <p class="set-desc">小黑已融入工具箱：随工具箱启动与退出，放射菜单直达文件、AI、工具箱与快捷抽号，也能被 AI 助手和随机点名驱动气泡播报</p>
          <div class="ui-rows">
            <div class="ui-row">
              <span class="ui-row-icon"><Icon name="power" :size="16" /></span>
              <div class="ui-row-text">
                <b>随工具箱启动</b>
                <span>{{ petStartHint }}</span>
              </div>
              <UiSwitch :model-value="pet.enabled" :disabled="!pet.supported || petBusy" label="随工具箱启动桌宠" @update:model-value="togglePetEnabled" />
            </div>
            <div class="ui-row">
              <span class="ui-row-icon"><Icon name="chat-dots-fill" :size="16" /></span>
              <div class="ui-row-text">
                <b>点名结果播报</b>
                <span>随机点名或桌宠快捷抽号抽中后，让小黑在桌面气泡里报出结果</span>
              </div>
              <UiSwitch :model-value="settings.general.petSayRollCall" label="点名结果播报" @update:model-value="togglePetSayRollCall" />
            </div>
          </div>
          <div class="pet-say-row">
            <input
              v-model="petSayText"
              class="ui-input"
              maxlength="120"
              placeholder="输入想让小黑说的话"
              spellcheck="false"
              @keyup.enter="sendPetSay"
            />
            <UiButton size="md" :disabled="!petSayText.trim() || petSaying" :loading="petSaying" @click="sendPetSay">
              <template #icon><Icon name="chat-dots-fill" :size="15" /></template>
              让它说句话
            </UiButton>
          </div>
          <div class="grid two btn-row">
            <UiButton :disabled="!pet.supported || petBusy" :loading="petBusy" @click="petRestart">
              <template #icon><Icon name="arrow-repeat" :size="15" /></template>
              重新召唤小黑
            </UiButton>
            <UiButton :disabled="!pet.running || petBusy" @click="petStop">
              <template #icon><Icon name="stop-fill" :size="15" /></template>
              让它休息
            </UiButton>
          </div>
          <p class="ui-hint">{{ petHint }}</p>
        </section>

        <!-- 存储与数据 -->
        <section class="card set-card">
          <p class="section-title"><Icon name="folder" :size="16" /> 存储与数据备份</p>
          <div class="label-row">
            <div class="ui-row-text">
              <b>本机数据占用</b>
              <span>{{ storageText }}（含本地文件、聊天记录、名单与设置）</span>
            </div>
            <UiButton size="md" @click="clearCache">清理缓存</UiButton>
          </div>
          <div class="mini-bar" role="progressbar" :aria-valuenow="storagePct" aria-valuemin="0" aria-valuemax="100">
            <motion.span :animate="{ width: storagePct + '%' }" :transition="spring.smooth" />
          </div>
          <p class="ui-hint">「清理缓存」仅清除天气缓存等临时数据，不会删除你上传的文件、名单或设置。</p>
          <div class="grid two btn-row">
            <UiButton @click="exportBackup"><template #icon><Icon name="download" :size="15" /></template>导出备份</UiButton>
            <UiButton @click="triggerImport"><template #icon><Icon name="upload" :size="15" /></template>导入备份</UiButton>
            <input ref="importInputRef" type="file" accept=".json,application/json" style="display: none" @change="importBackup" />
          </div>
        </section>

        <!-- 关于 -->
        <section class="card set-card about">
          <Icon name="logo" :size="44" />
          <h3>班级 AI 工具箱</h3>
          <span class="ui-hint">Version {{ appVersion }} · AI 与本地能力已接入</span>
          <div class="ui-row autostart-row">
            <span class="ui-row-icon"><Icon name="power" :size="16" /></span>
            <div class="ui-row-text">
              <b>开机自动启动</b>
              <span>登录 Windows 后自动打开工具箱悬浮窗</span>
            </div>
            <UiSwitch :model-value="autoStart" label="开机自动启动" @update:model-value="toggleAutoStart" />
          </div>
          <p class="ui-hint autostart-hint" v-if="!autoStartSupported">开机自启需桌面版支持，浏览器预览不可用</p>
          <div class="ui-row autostart-row">
            <span class="ui-row-icon"><Icon name="cpu" :size="16" /></span>
            <div class="ui-row-text">
              <b>Our Free Model 联动</b>
              <span>{{ ofmText }}</span>
            </div>
            <UiButton v-if="ofmSupported && ofm.installed" size="md" :loading="ofmBusy" @click="onOfmAction">{{ ofm.ready ? '重新检测' : '启动' }}</UiButton>
          </div>
          <div class="grid two btn-row about-btns">
            <UiButton variant="primary" @click="helpOpen = true"><template #icon><Icon name="message" :size="15" /></template>使用帮助</UiButton>
            <UiButton @click="goAiSettings"><template #icon><Icon name="key" :size="15" /></template>配置 AI 接口</UiButton>
            <UiButton :loading="updateChecking" @click="checkUpdateNow"><template #icon><Icon name="refresh" :size="15" /></template>检查更新</UiButton>
          </div>
          <p class="ui-hint copyright">Designed for Classroom · 大屏常驻版</p>
        </section>
      </div>
    </MotionPanes>

    <!-- 使用帮助 -->
    <UiDialog :open="helpOpen" title="使用帮助与 AI 指令示例" description="无论是否填入 API Key，在「AI 助手」里用自然语言说下面的话，都能直接驱动大屏工具：" overlay-id="settings-help" @update:open="helpOpen = $event">
      <ul class="help-list">
        <li><b>课堂计时</b>：「帮我倒计时 5 分钟」「正计时开始」「暂停计时」「取消计时」</li>
        <li><b>随机点名</b>：「随机点名」「抽 3 人回答问题」（默认不重复抽取，可在点名工具里改名单）</li>
        <li><b>主题外观</b>：「切换到深色模式」「切换为浅色模式」</li>
        <li><b>天气课表</b>：「今天有什么课」「今天天气怎么样」「打开天气实况」</li>
        <li><b>打开页面</b>：「打开计时器」「打开设置」「回到主页」</li>
        <li><b>文件联动</b>：在「文件」页上传 Word/文本/图片，预览时点击「问 AI 总结」即可自动发送给 AI 分析</li>
        <li><b>桌宠互动</b>：「让小黑说上课啦」「让小黑夸夸第三组」（桌宠运行时显示气泡字幕）</li>
      </ul>
      <p class="ui-hint help-tip">提示：在「工具箱」里随机点名、计时器等工具都支持全屏展示；「悬浮置顶小窗」可在批注课件时置顶显示时钟与快捷点名（需 Chrome / Edge）。</p>
      <template #actions>
        <UiButton variant="primary" block @click="helpOpen = false">我知道了</UiButton>
      </template>
    </UiDialog>

    <!-- 发现新版本 -->
    <UiDialog :open="updateOpen" title="发现新版本" :description="`最新版本 v${updateInfo?.latest ?? ''}，当前版本 v${updateInfo?.current ?? ''}`" overlay-id="settings-update" @update:open="updateOpen = $event">
      <p class="ui-hint">将打开 GitHub Releases 页面下载新安装包；便携版需手动替换 exe。安装版安装时会自动覆盖旧版本，本机数据不受影响。</p>
      <template #actions>
        <UiButton variant="plain" @click="updateOpen = false">暂不更新</UiButton>
        <UiButton variant="primary" @click="goReleasePage"><template #icon><Icon name="download" :size="15" /></template>前往下载页</UiButton>
      </template>
    </UiDialog>
  </div>
</template>

<script setup>
import { motion } from 'motion-v'
import { spring } from '../animation/presets.js'
import UiButton from '../components/ui/UiButton.vue'
import UiIconButton from '../components/ui/UiIconButton.vue'
import UiSwitch from '../components/ui/UiSwitch.vue'
import UiSlider from '../components/ui/UiSlider.vue'
import UiDialog from '../components/ui/UiDialog.vue'
import BlurText from '../components/ui/BlurText.vue'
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
import { enterPetSleep as enterPetSleepMode } from '../services/petSleep.js'
import { isQWeatherConfigured, testQWeatherConnection, generateEd25519KeyPair, clearWeatherCache } from '../services/weather.js'
import { checkForUpdate, getAppVersion, openReleasePage, getAutoStart, setAutoStart } from '../services/updater.js'
import { getOfmStatus, startOfm } from '../services/ofm.js'
import { getPetStatus, petControl, petSay, onPetChanged } from '../services/petBridge.js'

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

/* ---------- 在线更新检查（仅提示，不自动下载） ---------- */
const appVersion = ref('1.0.0')
const updateChecking = ref(false)
const updateOpen = ref(false)
const updateInfo = ref(null)

/* ---------- 开机自启（Electron 登录项） ---------- */
const autoStart = ref(false)
const autoStartSupported = ref(true)

/* ---------- Our Free Model 联动（桌面版启动时自动拉起本机网关） ---------- */
const ofmSupported = typeof window !== 'undefined' && Boolean(window.aitab?.desktop)
const ofmBusy = ref(false)
const ofm = ref({ ok: false, installed: false, running: false, ready: false, version: '', port: 18900, launching: false, error: '', reason: ofmSupported ? '' : 'web' })
const ofmText = computed(() => {
  const o = ofm.value
  if (!ofmSupported) return '需桌面版支持；工具箱启动时会自动拉起 Our Free Model'
  if (o.launching) return '正在启动 Our Free Model…'
  if (o.ready) return `运行中${o.version ? ' · ' + o.version : ''} · 端口 ${o.port} · 工具箱启动时自动拉起`
  if (o.running) return `已运行但尚未就绪 · 端口 ${o.port}`
  if (!o.installed) return '未检测到安装，安装 Our Free Model 后会自动联动'
  if (o.error) return o.error
  return '未运行 · 工具箱启动（含开机自启）时会自动拉起'
})
async function refreshOfm() {
  const st = await getOfmStatus()
  if (st?.ok) ofm.value = st
}
async function onOfmAction() {
  if (ofmBusy.value) return
  ofmBusy.value = true
  const wasReady = ofm.value.ready
  try {
    const st = ofm.value.ready ? await getOfmStatus() : await startOfm()
    if (st?.ok) {
      ofm.value = st
      if (st.ready && !wasReady) toast('已启动 Our Free Model', 'success')
      else if (st.ready) toast(`Our Free Model 运行中${st.version ? ' · ' + st.version : ''}`, 'info')
      else toast(st.error || '已发送启动请求，请稍后重新检测', st.error ? 'error' : 'info')
    }
  } finally {
    ofmBusy.value = false
  }
}

/* ---------- 桌宠（小黑）：宿主状态 / 启停 / 气泡指令 ---------- */
const petSupported = typeof window !== 'undefined' && Boolean(window.aitab?.desktop)
const pet = ref({ supported: false, running: false, enabled: false, pid: 0, reason: '', lastError: '', patch: null })
const petBusy = ref(false)
const petSaying = ref(false)
const petSayText = ref('大家好，我是小黑，今天也要认真听课哦')
let petTimer = 0
let petUnsub = null
const petStatusText = computed(() => {
  const p = pet.value
  if (p.running) return `运行中${p.pid ? ' · PID ' + p.pid : ''}`
  if (p.reason === 'env-off') return '已被环境变量关闭'
  if (p.reason === 'desktop-only' || p.reason === 'unavailable') return petSupported ? '未运行' : '需桌面版托管'
  if (!p.supported) return '未检测到桌宠'
  if (!p.enabled) return '已关闭自启'
  return '未运行'
})
const petStartHint = computed(() => {
  const p = pet.value
  if (!petSupported) return '桌面版启动时自动拉起小黑，退出时一并结束（当前为浏览器预览，仅可发送气泡指令）'
  if (p.enabled) return '工具箱启动时自动拉起小黑，退出时一并结束'
  return '已关闭自动启动，可手动「重新召唤小黑」'
})
const petHint = computed(() => {
  const p = pet.value
  if (!petSupported) return '进程托管需桌面版支持；当前页面仍可通过本地桥向运行中的小黑发送气泡指令'
  if (!p.supported) return '未找到 pet/xiaohei-pet.exe：请确认安装包内含桌宠资源，或用环境变量 AITAB_PET_DIR 指定目录'
  if (p.reason === 'env-off') return '环境变量 AITAB_PET=0 已临时禁用自动启动，去掉后重启工具箱即可恢复'
  if (p.running) {
    const copied = Number(p.patch?.copied) || 0
    return `小黑由工具箱托管运行${copied ? `，本次已自动同步 ${copied} 个注入补丁文件` : '，注入补丁已是最新'}；点它可唤醒工具箱，右键菜单可直达各页面`
  }
  if (!p.enabled) return '已关闭「随工具箱启动」，可点「重新召唤小黑」手动启动'
  if (p.lastError) return '最近一次启动失败：' + p.lastError
  return '工具箱启动时会自动拉起小黑，退出时一并结束'
})
async function refreshPet() {
  try { pet.value = await getPetStatus() } catch {}
}
async function runPetOp(op, okMsg) {
  if (petBusy.value) return
  petBusy.value = true
  try {
    const r = await petControl(op)
    if (r.pet) pet.value = r.pet
    else await refreshPet()
    if (r.ok && okMsg) toast(okMsg, 'success')
    else if (!r.ok) toast(r.error === 'desktop-only' ? '进程托管需桌面版支持' : (r.error || '操作失败'), r.error === 'desktop-only' ? 'info' : 'error')
  } finally {
    petBusy.value = false
  }
}
function togglePetEnabled() {
  runPetOp(pet.value.enabled ? 'disable' : 'enable', pet.value.enabled ? '已关闭随工具箱启动' : '已开启随工具箱启动')
}
function petRestart() { runPetOp('restart', '已重新召唤小黑') }
function petStop() { runPetOp('stop', '小黑已休息') }
function togglePetSayRollCall() {
  settings.general.petSayRollCall = !settings.general.petSayRollCall
  toast(settings.general.petSayRollCall ? '点名后小黑会播报结果' : '已关闭点名播报', 'success')
}
async function sendPetSay() {
  const text = petSayText.value.trim()
  if (!text || petSaying.value) return
  petSaying.value = true
  try {
    const r = await petSay(text, { seconds: 5 })
    if (r.ok) toast('已让小黑说句话', 'success')
    else if (r.error === 'empty-text') toast('先输入想让小黑说的话', 'warning')
    else toast('桌宠未连接，暂时无法发送气泡', 'warning')
  } finally {
    petSaying.value = false
  }
}

onMounted(async () => {
  appVersion.value = await getAppVersion(appVersion.value)
  await refreshPet()
  petUnsub = onPetChanged(refreshPet)
  petTimer = setInterval(refreshPet, 3000)
  const st = await getAutoStart()
  if (st.ok) {
    autoStart.value = st.enabled
  } else {
    autoStartSupported.value = false
    autoStart.value = false
  }
  if (ofmSupported) await refreshOfm()
})
async function toggleAutoStart() {
  const next = !autoStart.value
  const res = await setAutoStart(next)
  if (res.ok) {
    autoStart.value = res.enabled
    toast(res.enabled ? '已开启开机自启（登录后自动打开）' : '已关闭开机自启', 'success')
  } else if (res.reason === 'web') {
    toast('开机自启需使用桌面版（Electron）', 'error')
  } else {
    toast('设置失败：' + (res.message || '未知错误'), 'error')
  }
}

async function checkUpdateNow() {
  if (updateChecking.value) return
  updateChecking.value = true
  try {
    const res = await checkForUpdate()
    if (!res.ok) {
      const msg = res.reason === 'not-configured'
        ? '尚未配置更新源（GitHub 仓库）'
        : res.reason === 'web'
          ? '浏览器预览不检查更新，请使用桌面版'
          : '检查更新失败，请检查网络'
      toast(msg, 'error')
      return
    }
    if (res.hasUpdate) {
      updateInfo.value = res
      updateOpen.value = true
    } else {
      toast(`已是最新版本（v${res.current}）`, 'success')
    }
  } finally {
    updateChecking.value = false
  }
}
function goReleasePage() {
  openReleasePage(updateInfo.value?.url)
  updateOpen.value = false
}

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
/* 模型勾选：只有勾选的模型才会出现在 AI 助手的模型选择面板（visibleModels 为 null 时默认全部勾选） */
function isModelVisible(id) {
  const vis = settings.ai.visibleModels
  if (!Array.isArray(vis)) return true
  return vis.includes(id)
}
const visibleModelCount = computed(() => remoteModelList.value.filter((m) => isModelVisible(m.id)).length)
function setModelVisible(id, on) {
  const ids = Array.isArray(settings.ai.remoteModels) ? settings.ai.remoteModels : []
  const base = Array.isArray(settings.ai.visibleModels) ? settings.ai.visibleModels : ids.slice()
  const set = new Set(base)
  if (on) set.add(id)
  else set.delete(id)
  // 按上游列表顺序保存，避免脏 id 残留
  settings.ai.visibleModels = ids.filter((x) => set.has(x))
}
function setAllModelsVisible(on) {
  const ids = Array.isArray(settings.ai.remoteModels) ? settings.ai.remoteModels : []
  settings.ai.visibleModels = on ? ids.slice() : []
  toast(
    on ? `已勾选全部 ${ids.length} 个模型，AI 助手将全部显示` : '已取消勾选全部模型，AI 助手模型选择将为空',
    on ? 'success' : 'info',
  )
}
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
    // 已显式勾选过模型时，只保留仍在上游列表中的 id（新出现的模型默认不勾选）
    if (Array.isArray(settings.ai.visibleModels)) {
      const allow = new Set(settings.ai.visibleModels)
      settings.ai.visibleModels = ids.filter((id) => allow.has(id))
    }
    // 拉取到可用模型后，如果当前仍是内置演示模型或不在上游列表内，自动切到第一个上游模型
    if (ids.length && !ids.includes(settings.ai.model)) {
      settings.ai.model = ids[0]
    }
    if (ids.length) {
      const tierCount = entries.filter(([, info]) => Array.isArray(info?.efforts) && info.efforts.length).length
      toast(
        tierCount
          ? `已拉取 ${ids.length} 个上游模型，其中 ${tierCount} 个含思考档位`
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
  { key: 'sound', label: '课堂提示音与铃声', desc: '点名滚动音效、加分音效与倒计时到点铃声', icon: 'volume' },
  { key: 'tts', label: 'AI 回答自动朗读', desc: '每次 AI 回复完成后自动用语音念出来', icon: 'sparkles' },
  { key: 'notify', label: '桌面系统通知', desc: '计时结束时向 Windows 桌面推送系统通知', icon: 'bell' },
  { key: 'reduceMotion', label: '减弱动态效果', desc: '降低动画与模糊强度，投影更省电流畅', icon: 'wand' },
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

/* 息屏：界面全黑消失，只剩桌面上的小黑悬浮球；点悬浮球唤醒（PetSleep 覆盖层接管后续交互） */
function enterPetSleep() {
  enterPetSleepMode()
  toast('已息屏 · 点一下桌面上的小黑即可唤醒')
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
        body { margin:0; font-family: 'HarmonyOS Sans', 'HarmonyOS Sans SC', system-ui, 'Microsoft YaHei', sans-serif; background:#141413; color:#f5f4f1; height:100vh; display:flex; flex-direction:column; align-items:center; padding:22px 18px; box-sizing:border-box; user-select:none; }
        .clock { font-size:52px; font-weight:700; letter-spacing:-0.02em; font-variant-numeric:tabular-nums; }
        .timer { margin-top:10px; font-size:24px; font-weight:600; color:#f5f4f1; font-variant-numeric:tabular-nums; min-height:30px; }
        .sep { width:100%; height:1px; background:#302f2c; margin:18px 0; }
        .label { font-size: var(--fs-lg); color:#a8a6a0; margin-bottom:12px; align-self:flex-start; }
        .btn { border:none; cursor:pointer; font-weight:600; border-radius:12px; padding:12px 18px; font-size: var(--fs-2xl); background:#e5484d; color:#fbfaf8; width:100%; }
        .btn:active { opacity:.86; }
        .btn2 { margin-top:10px; background:transparent; border:1px solid #4a4844; color:#f5f4f1; font-size: var(--fs-lg); padding:10px; }
        .roll { margin-top:18px; text-align:center; min-height:80px; }
        .roll b { display:block; font-size:34px; color:#f5f4f1; }
        .roll span { font-size:15px; color:#a8a6a0; }
      </style>
      <div class="clock" id="c">--:--</div>
      <div class="timer" id="t"></div>
      <div class="sep"></div>
      <div class="label">课堂快捷工具（实时同步大屏工具箱）</div>
      <button class="btn" id="rollBtn">随机点名一位</button>
      <button class="btn btn2" id="timerBtn">3 分钟倒计时</button>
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
  clearInterval(petTimer)
  if (typeof petUnsub === 'function') petUnsub()
  if (pipWindow && !pipWindow.closed) { try { pipWindow.close() } catch {} }
})
</script>

<style scoped>
.settings-tabs {
  margin-top: var(--g2);
}
.settings-tabs :deep(.c-direction-tabs) {
  position: sticky;
  top: 0;
  z-index: 5;
}
/* 卡片：内边距 16，卡片间距 12（栅格） */
.set-card {
  display: flex;
  flex-direction: column;
  gap: var(--g3);
  padding: var(--g4);
}
.set-card + .set-card,
.settings-general {
  margin-top: var(--g3);
}
.settings-general .set-card + .set-card {
  margin-top: var(--g3);
}
.set-card.flash {
  box-shadow: inset 0 0 0 2px var(--accent);
  transition: box-shadow var(--dur-3) var(--ease-out) 0s, color var(--dur-3) var(--ease-out) 0s;
}
.set-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--g2);
}
.set-desc {
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--text-3);
  margin-top: calc(var(--g3) * -1 + var(--gh));
}
/* 状态胶囊：非交互标签，高 24 */
.state-pill {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 var(--g2);
  border-radius: var(--r-pill);
  font-size: var(--t-caption);
  line-height: 1;
  font-weight: var(--fw-semibold);
  background: var(--paper-3);
  color: var(--ink-2);
  white-space: nowrap;
}
.state-pill.on {
  background: var(--green-soft);
  color: var(--green-text);
}

.avatar-setting {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--g3);
  padding: var(--g3);
  border-radius: var(--r-xl);
  background: var(--paper);
  border: 1px solid var(--rule);
}
.avatar-meta {
  display: flex;
  flex-direction: column;
  gap: var(--gh);
  min-width: 0;
}
.avatar-actions {
  display: flex;
  flex-direction: column;
  gap: var(--g1);
}
.avatar-file {
  display: none;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--g1) var(--g2);
}
.chip.tint.active {
  background: var(--accent-soft);
  color: var(--accent-text);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--g2);
  min-height: var(--ctl-sm);
}

/* 输入框尾部按钮：按钮 28×28，距右边 4，与 36 高输入框垂直居中 */
.input-trail {
  position: relative;
}
.input-trail .ui-input {
  padding-right: 40px;
}
.input-trail .ui-iconbtn {
  position: absolute;
  right: var(--g1);
  top: 50%;
  transform: translateY(-50%);
}
.input-trail .ui-iconbtn:active {
  transform: translateY(-50%) scale(var(--press-scale));
}

.remote-models {
  border-radius: var(--r-xl);
  background: var(--surface-inset);
  border: 1px solid var(--line);
  padding: var(--g2);
}
.remote-models.empty {
  padding: var(--g2) var(--g3);
}
.rm-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--g1) var(--g2);
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  font-weight: var(--fw-semibold);
  color: var(--text-2);
  margin-bottom: var(--g1);
}
.rm-head b {
  color: var(--accent-text);
}
.rm-head-ops {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--g2);
}
.rm-op {
  padding: 0;
  font-size: var(--t-caption);
  line-height: var(--lh-caption);
  font-weight: var(--fw-medium);
  color: var(--accent-text);
  border-radius: var(--r-sm);
}
.rm-op:hover {
  text-decoration: underline;
}
.rm-time {
  flex: none;
  font-weight: var(--fw-medium);
  font-size: var(--t-caption);
  color: var(--text-3);
}
.rm-list {
  display: flex;
  flex-direction: column;
  gap: var(--g1);
  max-height: 216px;
  overflow-y: auto;
}
.rm-chip {
  display: flex;
  align-items: center;
  gap: var(--g2);
  width: 100%;
  height: var(--ctl-md);
  padding: 0 var(--g3);
  border-radius: var(--r-md);
  border: 1px solid transparent;
  background: var(--surface);
  color: var(--text-1);
  text-align: left;
  cursor: pointer;
  user-select: none;
  outline: none;
  transition: border-color var(--dur-2) ease, background var(--dur-2) ease;
}
.rm-chip:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.rm-chip:hover {
  border-color: color-mix(in srgb, var(--accent) 32%, transparent);
}
.rm-chip.active {
  border-color: color-mix(in srgb, var(--accent) 55%, transparent);
  background: var(--accent-soft);
}
.rm-check {
  flex: none;
  width: 15px;
  height: 15px;
  margin: 0;
  accent-color: var(--accent);
  cursor: pointer;
}
.rm-chip.off .rm-name {
  color: var(--text-3);
  font-weight: var(--fw-medium);
}
.rm-name {
  flex: 1;
  font-size: var(--t-subhead);
  line-height: var(--lh-subhead);
  font-weight: var(--fw-semibold);
}
.rm-tier {
  flex: none;
  font-size: var(--t-caption);
  line-height: var(--lh-caption);
  color: var(--text-3);
  max-width: 150px;
}
.rm-chip.active .rm-tier {
  color: var(--accent-text);
}
.rm-tier.fallback {
  opacity: 0.8;
}
.rm-empty {
  display: flex;
  align-items: flex-start;
  gap: var(--gap-icon);
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--text-3);
}
.rm-empty :deep(.bi) {
  margin-top: 1px;
}

.scale-val {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 var(--g2);
  border-radius: var(--r-pill);
  font-size: var(--t-footnote);
  line-height: 1;
  font-weight: var(--fw-bold);
  color: var(--accent-text);
  background: var(--accent-soft);
}

.test-result {
  padding: var(--g2) var(--g3);
  border-radius: var(--r-xl);
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
}
.test-result b {
  display: inline-flex;
  align-items: center;
  gap: var(--gap-icon-sm);
  font-weight: var(--fw-semibold);
}
.test-result.ok {
  background: var(--green-soft);
  color: var(--green-text);
}
.test-result.err {
  background: var(--accent-soft);
  color: var(--accent-text);
}
.tr-reply,
.tr-err-msg {
  margin-top: var(--gh);
  word-break: break-word;
}
.key-hint {
  line-height: var(--lh-callout);
}

/* 二选一卡片：高 44，选中态角标弹簧缩放 */
.grid.two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--g2);
}
.choice {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--gap-icon);
  height: var(--ctl-xl);
  border-radius: var(--r-xl);
  background: var(--surface-inset);
  font-size: var(--t-body);
  line-height: 1;
  font-weight: var(--fw-semibold);
  color: var(--text-2);
  transition: transform var(--dur-2) var(--ease-apple), color var(--dur-2) ease, background var(--dur-2) ease;
}
@media (hover: hover) {
  .choice:hover {
    color: var(--text-1);
  }
}
.choice:active {
  transform: scale(var(--press-scale));
}
.choice.active {
  background: var(--accent-soft);
  color: var(--accent-text);
  box-shadow: inset 0 0 0 1px var(--accent);
}
.choice-ind {
  position: absolute;
  top: -6px;
  right: -6px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--accent);
}
.choice-ind::after {
  content: '';
  position: absolute;
  inset: 5px;
  border-radius: 1px;
  border: 2px solid var(--on-accent);
  border-top: 0;
  border-right: 0;
  transform: rotate(-45deg) translate(-1px, -1px);
}

.ui-rows {
  margin: 0 calc(var(--g4) * -1);
  padding: 0 var(--g4);
}
.btn-row {
  margin-top: var(--gh);
}
/* 息屏按钮独占一行 */
.btn-row .sleep-btn {
  grid-column: 1 / -1;
}

.mini-bar {
  height: 6px;
  border-radius: var(--r-pill);
  background: var(--paper-4);
  overflow: hidden;
}
.mini-bar span {
  display: block;
  height: 100%;
  border-radius: var(--r-pill);
  background: var(--accent);
}

.about {
  align-items: center;
  text-align: center;
  padding: var(--g6) var(--g4) var(--g5);
}
.about h3 {
  font-size: var(--t-title3);
  line-height: var(--lh-title3);
  font-weight: var(--fw-bold);
}
/* 开机自启行：在居中卡片内拉满整行、左对齐，与其它设置行同几何 */
.autostart-row {
  width: 100%;
  text-align: left;
  margin-top: var(--g2);
  padding-top: var(--g3);
  padding-bottom: var(--g3);
  box-shadow: 0 -1px 0 var(--rule);
}
.autostart-row .ui-row-icon {
  color: var(--accent);
}
.autostart-hint {
  width: 100%;
  text-align: left;
}
.about-btns {
  width: 100%;
  margin-top: var(--g1);
}
.copyright {
  letter-spacing: 0.04em;
}

.help-list {
  display: flex;
  flex-direction: column;
  gap: var(--g2);
  padding-left: var(--g4);
}
.help-list li {
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--text-2);
  list-style-type: disc;
}
.help-list b {
  color: var(--text-1);
}
.help-tip {
  margin-top: var(--g3);
}

.qweather-link {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--accent-text);
}
.mono-input {
  font-size: var(--t-footnote);
  letter-spacing: 0.01em;
}
.pubkey-box {
  padding: var(--g3);
  border-radius: var(--r-xl);
  background: color-mix(in srgb, var(--green) 9%, transparent);
  border: 1px dashed color-mix(in srgb, var(--green) 45%, transparent);
}
.pet-say-row {
  display: flex;
  align-items: center;
  gap: var(--g2);
  margin-top: var(--g3);
}
.pet-say-row .ui-input {
  flex: 1;
  min-width: 0;
}
.pet-say-row .ui-btn {
  flex: none;
}
</style>
