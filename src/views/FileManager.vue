<template>
  <div
    ref="viewEl"
    class="view files-view"
    @dragenter="onDragEnter"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <!-- 隐藏文件选择框：工具条 / 悬浮球「上传文件」共用 -->
    <input
      ref="fileInput"
      type="file"
      multiple
      class="visually-hidden-input"
      aria-hidden="true"
      tabindex="-1"
      @change="onFileChange"
    />
    <!-- 页头 + 展开工具条（组件库 #21：点放大镜原地展开搜索，另有上传 / 新建 / 收藏快捷钮） -->
    <div class="head">
      <div class="head-text">
        <BlurText class="page-title" tag="h2" text="文件管理" />
        <p class="page-sub">桌面、我的文件与电脑磁盘，一处浏览</p>
      </div>
      <MotionComp
        class="files-toolbar"
        comp="toolbar-dynamic"
        :patches="toolbarPatches"
        @ready="onToolbarReady"
      />
    </div>

    <!-- 初始化加载态 -->
    <div v-if="!ready" class="empty files-loading">
      <!-- 组件库 #19 流光骨架屏 + #1 液体进度条 -->
      <MotionComp comp="skeleton-shine" :scale="1.1" />
      <MotionComp comp="liquid-progress" :scale="0.9" />
      <p>正在加载本地资料库…</p>
      <span>文件保存在本机浏览器，不上传到任何服务器</span>
    </div>

    <!-- 搜索结果模式 -->
    <template v-else-if="isSearching">
      <motion.div class="search-meta" v-bind="rise(0)">
        <UiButton variant="plain" size="sm" class="back-btn" @click="keyword = ''">
          <template #icon><Icon name="arrow-left" :size="14" /></template>
          返回
        </UiButton>
        <span>找到 <b class="num">{{ totalSearchCount }}</b> 个与「{{ keyword.trim() }}」相关的项目</span>
      </motion.div>
      <template v-if="totalSearchCount">
        <template v-if="desktopSearchResults.length">
          <p class="section-label search-label">桌面 <span class="num">({{ desktopSearchResults.length }})</span></p>
          <div class="ui-list">
            <motion.div v-for="(ent, i) in desktopSearchResults" :key="ent.path" v-bind="rise(Math.min(i + 1, 8))">
              <button class="disk-row card" @click="onDiskOpen(ent)">
                <div class="row-tile">
                  <Icon :name="diskMeta(ent).icon" :size="20" color="var(--paper)" />
                </div>
                <span class="row-main">
                  <span class="row-name t-body">{{ ent.name }}</span>
                  <span class="row-meta t-footnote num">{{ diskMetaText(ent) }}</span>
                </span>
                <UiIconButton v-if="!ent.isDir" size="sm" label="下载" @click.stop="diskDownload(ent)">
                  <Icon name="download" :size="16" />
                </UiIconButton>
                <Icon v-else name="chevron-right" :size="15" color="var(--text-3)" />
              </button>
            </motion.div>
          </div>
        </template>
        <template v-if="searchResults.length">
          <p v-if="desktopSearchResults.length" class="section-label search-label">我的文件 <span class="num">({{ searchResults.length }})</span></p>
          <div class="ui-list">
            <motion.div v-for="(item, i) in searchResults" :key="item.id" v-bind="rise(i + 1)">
              <FileRow
                :item="item"
                :starred="item.starred"
                @preview="openPreview"
                @open-folder="openSearchFolder"
                @star="onToggleStar"
                @rename="openRename"
                @move="openMove"
                @delete="openDelete"
                @download="downloadItem"
                @share="shareItem"
              />
            </motion.div>
          </div>
        </template>
      </template>
      <motion.div v-else class="empty" v-bind="rise(1)">
        <Icon name="search" :size="40" color="var(--text-3)" />
        <p>没有找到相关文件或文件夹</p>
        <span>换个关键词试试吧</span>
      </motion.div>
    </template>

    <!-- 常规浏览模式：设备与驱动器在上方，我的文件 / 磁盘目录在下方，同一页不分页 -->
    <template v-else>
      <!-- 设备与驱动器（资源管理器信息结构 + Swiss 发丝线 / 单一墨色） -->
      <motion.section class="drives" aria-labelledby="drives-title" v-bind="rise(0)">
        <div class="sec-head">
          <h3 id="drives-title" class="eyebrow">设备与驱动器</h3>
          <span v-if="drives.length" class="sec-count num">{{ drives.length }} 个</span>
        </div>
        <div v-if="drivesLoading && !drives.length" class="drives-state">
          <MotionComp comp="skeleton-shine" :scale="0.8" />
          <span>正在读取磁盘与 U 盘…</span>
        </div>
        <div v-else-if="drivesError && !drives.length" class="drives-state">
          <span>无法读取磁盘列表：{{ drivesError }}</span>
          <UiButton variant="plain" size="sm" @click="reloadDrives">重试</UiButton>
        </div>
        <div v-else-if="drives.length" class="drive-grid">
          <button
            v-for="d in drives"
            :key="d.path"
            class="drive-card"
            :class="{ on: currentDrive === d.letter }"
            :aria-current="currentDrive === d.letter ? 'true' : undefined"
            @click="goDisk(d.path)"
          >
            <span class="drive-ico" aria-hidden="true"><Icon :name="driveIcon(d.driveType)" :size="22" /></span>
            <span class="drive-body">
              <span class="drive-name">{{ d.name }}</span>
              <span
                v-if="d.size > 0"
                class="drive-bar"
                role="progressbar"
                :aria-valuenow="driveUsedPct(d)"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-label="d.name + ' 已用空间'"
              >
                <span class="drive-bar-fill" :style="{ transform: 'scaleX(' + driveUsedPct(d) / 100 + ')' }"></span>
              </span>
              <span class="drive-meta num">{{ driveMetaText(d) }}</span>
            </span>
          </button>
        </div>
      </motion.section>

      <!-- 当前位置面包屑（我的文件 / 磁盘路径） -->
      <motion.nav class="pathbar" aria-label="当前位置" v-bind="rise(1)">
        <template v-if="inDisk">
          <button class="crumb crumb-lib" @click="goLib">
            <Icon name="arrow-left" :size="13" />
            我的文件
          </button>
          <span class="crumb-div" aria-hidden="true"></span>
          <template v-for="(crumb, i) in pcCrumbs" :key="crumb.path">
            <Icon v-if="i > 0" class="crumb-sep" name="chevron-right" :size="12" color="var(--text-3)" />
            <button class="crumb" :class="{ current: i === pcCrumbs.length - 1 }" :aria-current="i === pcCrumbs.length - 1 ? 'page' : undefined" @click="goDisk(crumb.path)">
              <Icon v-if="i === 0" name="pc" :size="13" />
              {{ crumb.name }}
            </button>
          </template>
          <UiIconButton class="path-refresh" size="sm" label="刷新" @click="reloadDisk">
            <Icon name="refresh" :size="14" />
          </UiIconButton>
        </template>
        <template v-else>
          <template v-for="(crumb, i) in crumbs" :key="crumb.id">
            <Icon v-if="i > 0" class="crumb-sep" name="chevron-right" :size="12" color="var(--text-3)" />
            <button class="crumb" :class="{ current: i === crumbs.length - 1 }" :aria-current="i === crumbs.length - 1 ? 'page' : undefined" @click="jumpTo(crumb)">
              <Icon v-if="i === 0" name="folder" :size="13" />
              {{ crumb.name }}
            </button>
          </template>
        </template>
      </motion.nav>

      <!-- 磁盘目录（磁盘 / U 盘，只读） -->
      <template v-if="inDisk">
        <div v-if="diskLoading && !diskEntries.length" class="empty files-loading">
          <MotionComp comp="skeleton-shine" :scale="1.1" />
          <p>正在读取…</p>
          <span>{{ diskPath }}</span>
        </div>
        <motion.div v-else-if="diskError" class="empty" v-bind="rise(1)">
          <Icon name="error" :size="40" color="var(--text-3)" />
          <p>无法读取该位置</p>
          <span>{{ diskError }}</span>
          <UiButton variant="plain" size="sm" @click="reloadDisk">重试</UiButton>
        </motion.div>
        <motion.div v-else-if="!diskFiltered.length" class="empty" v-bind="rise(1)">
          <Icon :name="keyword.trim() ? 'search' : 'folder'" :size="40" color="var(--text-3)" />
          <p>{{ keyword.trim() ? '没有匹配的项目' : '这个文件夹是空的' }}</p>
          <span v-if="keyword.trim()">换个关键词试试吧</span>
        </motion.div>
        <div v-else class="ui-list">
          <motion.div v-for="(ent, i) in diskFiltered" :key="ent.path" v-bind="rise(Math.min(i + 1, 8))">
            <button class="disk-row card" @click="onDiskOpen(ent)">
              <div class="row-tile">
                <Icon :name="diskMeta(ent).icon" :size="20" color="var(--paper)" />
              </div>
              <span class="row-main">
                <span class="row-name t-body">{{ ent.name }}</span>
                <span class="row-meta t-footnote num">{{ diskMetaText(ent) }}</span>
              </span>
              <UiIconButton v-if="!ent.isDir" size="sm" label="下载" @click.stop="diskDownload(ent)">
                <Icon name="download" :size="16" />
              </UiIconButton>
              <Icon v-else name="chevron-right" :size="15" color="var(--text-3)" />
            </button>
          </motion.div>
        </div>
      </template>

      <template v-else>
        <!-- 分类页签（弹簧指示条）+ 视图切换 -->
        <motion.div class="toolbar" v-bind="rise(0)">
          <UiTabs
            class="cat-tabs"
            :tabs="categories"
            label="文件分类"
            :model-value="category"
            @update:model-value="category = $event"
          />
          <div class="seg" role="group" aria-label="视图切换">
            <motion.span class="seg-ind" aria-hidden="true" :animate="{ x: viewMode === 'list' ? '0%' : '100%' }" :transition="spring.bouncy" />
            <button class="seg-btn" :class="{ on: viewMode === 'list' }" :aria-pressed="viewMode === 'list'" title="列表视图" aria-label="列表视图" @click="setViewMode('list')">
              <Icon name="list" :size="16" />
            </button>
            <button class="seg-btn" :class="{ on: viewMode === 'grid' }" :aria-pressed="viewMode === 'grid'" title="网格视图" aria-label="网格视图" @click="setViewMode('grid')">
              <Icon name="grid" :size="16" />
            </button>
          </div>
        </motion.div>

      <!-- 桌面索引（只读）：我的文件根目录展示本机桌面，文件夹优先 -->
      <section v-if="showDesktop" class="desk-sec" aria-labelledby="desk-title">
        <div class="sec-head desk-head">
          <div class="desk-head-main">
            <h3 id="desk-title" class="eyebrow">桌面</h3>
            <span v-if="desktopPath" class="desk-path num" :title="desktopPath">{{ desktopPath }}</span>
          </div>
          <div class="desk-head-side">
            <span v-if="desktopEntries.length" class="sec-count num">{{ desktopFolders.length }} 个文件夹 · {{ desktopFiles.length }} 个文件</span>
            <UiIconButton size="sm" label="刷新桌面" @click="reloadDesktop">
              <Icon name="refresh" :size="14" />
            </UiIconButton>
          </div>
        </div>
        <div v-if="desktopLoading && !desktopEntries.length" class="drives-state">
          <MotionComp comp="skeleton-shine" :scale="0.8" />
          <span>正在索引桌面…</span>
        </div>
        <div v-else-if="desktopError && !desktopEntries.length" class="drives-state">
          <span>无法读取桌面：{{ desktopError }}</span>
          <UiButton variant="plain" size="sm" @click="reloadDesktop">重试</UiButton>
        </div>
        <div v-else-if="desktopMissing" class="drives-state">
          <span>未找到当前用户的桌面文件夹</span>
        </div>
        <template v-else>
          <!-- 文件夹优先 -->
          <div v-if="desktopFolders.length" class="folder-grid desk-folders">
            <motion.button
              v-for="(folder, i) in desktopFolders"
              :key="folder.path"
              type="button"
              class="folder-card card desk-folder"
              v-bind="rise(Math.min(i + 1, 8))"
              :while-press="{ scale: 0.98 }"
              @click="goDisk(folder.path)"
            >
              <div class="folder-tile">
                <Icon name="folder" :size="22" />
              </div>
              <div class="folder-info">
                <p class="folder-name t-body" :title="folder.name">{{ folder.name }}</p>
                <span class="folder-count t-footnote num">{{ typeof folder.count === 'number' ? folder.count + ' 个项目' : '文件夹' }}</span>
              </div>
              <Icon name="chevron-right" :size="15" color="var(--text-3)" />
            </motion.button>
          </div>
          <div v-if="desktopFiles.length" class="files-section desk-files">
            <p class="section-label">文件 <span class="num">({{ desktopFiles.length }})</span></p>
            <div v-if="viewMode === 'list'" class="ui-list">
              <motion.div v-for="(ent, i) in desktopFiles" :key="ent.path" v-bind="rise(Math.min(i + 1, 8))">
                <button class="disk-row card" @click="onDiskOpen(ent)">
                  <div class="row-tile">
                    <Icon :name="diskMeta(ent).icon" :size="20" color="var(--paper)" />
                  </div>
                  <span class="row-main">
                    <span class="row-name t-body">{{ ent.name }}</span>
                    <span class="row-meta t-footnote num">{{ diskMetaText(ent) }}</span>
                  </span>
                  <UiIconButton size="sm" label="下载" @click.stop="diskDownload(ent)">
                    <Icon name="download" :size="16" />
                  </UiIconButton>
                </button>
              </motion.div>
            </div>
            <div v-else class="file-grid">
              <motion.button
                v-for="(ent, i) in desktopFiles"
                :key="ent.path"
                type="button"
                class="file-card card desk-file-card"
                v-bind="rise(Math.min(i + 1, 8))"
                :while-press="{ scale: 0.98 }"
                @click="onDiskOpen(ent)"
              >
                <div class="file-card-top">
                  <div class="file-tile">
                    <Icon :name="diskMeta(ent).icon" :size="22" color="var(--paper)" />
                  </div>
                </div>
                <p class="file-name t-body" :title="ent.name">{{ ent.name }}</p>
                <span class="file-meta t-footnote num">{{ formatBytes(ent.size) }} · {{ dateText(ent.mtimeMs) }}</span>
              </motion.button>
            </div>
          </div>
          <div v-if="!desktopFolders.length && !desktopFiles.length" class="desk-empty t-footnote">
            {{ category === 'starred' ? '桌面文件不支持收藏，切回「全部」可查看' : category === 'all' ? '桌面暂无文件或文件夹' : '桌面暂无该分类的文件' }}
          </div>
        </template>
      </section>

      <!-- 本机资料库（上传 / 新建的文件夹与文件；根目录时排在桌面之后） -->
      <p v-if="showDesktop && (visibleFolders.length || visibleFiles.length)" class="section-label lib-label">本机资料库</p>

      <!-- 文件夹卡片 -->
      <div v-if="visibleFolders.length" class="folder-grid">
        <motion.div
          v-for="(folder, i) in visibleFolders"
          :key="folder.id"
          class="folder-card card"
          role="button"
          tabindex="0"
          v-bind="rise(i + 2)"
          :while-press="{ scale: 0.98 }"
          @click="enterFolder(folder)"
          @keyup.enter="enterFolder(folder)"
        >
          <div class="folder-tile">
            <Icon name="folder" :size="22" />
          </div>
          <div class="folder-info">
            <p class="folder-name t-body">{{ folder.name }}</p>
            <span class="folder-count t-footnote num">{{ folder.count }} 个项目</span>
          </div>
          <UiMenu :open="folderMenuId === folder.id" overlay-id="folder-menu" @update:open="folderMenuId = $event ? folder.id : ''">
            <template #trigger>
              <UiIconButton size="sm" label="文件夹操作" @click.stop>
                <Icon name="more-h" :size="16" />
              </UiIconButton>
            </template>
            <DropdownMenuItem class="ui-menu-item" @select="folderAction(folder, 'open')">
              <Icon name="eye" :size="15" /> 打开
            </DropdownMenuItem>
            <DropdownMenuItem class="ui-menu-item" @select="folderAction(folder, 'star')">
              <Icon name="star" :size="15" /> {{ folder.starred ? '取消收藏' : '收藏' }}
            </DropdownMenuItem>
            <DropdownMenuItem class="ui-menu-item" @select="folderAction(folder, 'rename')">
              <Icon name="pencil" :size="15" /> 重命名
            </DropdownMenuItem>
            <DropdownMenuItem class="ui-menu-item" @select="folderAction(folder, 'move')">
              <Icon name="folder" :size="15" /> 移动到…
            </DropdownMenuItem>
            <DropdownMenuSeparator class="ui-menu-sep" />
            <DropdownMenuItem class="ui-menu-item danger" @select="folderAction(folder, 'delete')">
              <Icon name="trash" :size="15" /> 删除
            </DropdownMenuItem>
          </UiMenu>
        </motion.div>
      </div>

      <!-- 文件区域 -->
      <div v-if="visibleFiles.length" class="files-section">
        <motion.p class="section-label" v-bind="rise(3)">
          文件 <span class="num">({{ visibleFiles.length }})</span>
        </motion.p>
        <div v-if="viewMode === 'list'" class="ui-list">
          <motion.div v-for="(file, i) in visibleFiles" :key="file.id" v-bind="rise(i + 4)">
            <FileRow
              :item="file"
              :starred="file.starred"
              @preview="openPreview"
              @open-folder="enterFolder"
              @star="onToggleStar"
              @rename="openRename"
              @move="openMove"
              @delete="openDelete"
              @download="downloadItem"
              @share="shareItem"
            />
          </motion.div>
        </div>
        <div v-else class="file-grid">
          <motion.div
            v-for="(file, i) in visibleFiles"
            :key="file.id"
            class="file-card card"
            role="button"
            tabindex="0"
            v-bind="rise(i + 4)"
            :while-press="{ scale: 0.98 }"
            @click="openPreview(file)"
            @keyup.enter="openPreview(file)"
          >
            <div class="file-card-top">
              <div class="file-tile">
                <Icon :name="getTypeMeta(file).icon" :size="22" color="var(--paper)" />
              </div>
              <UiIconButton
                size="sm"
                class="grid-star"
                :class="{ active: file.starred }"
                :label="file.starred ? '取消收藏' : '收藏'"
                @click.stop="onToggleStar(file.id)"
              >
                <Icon :name="file.starred ? 'star-fill' : 'star'" :size="16" />
              </UiIconButton>
            </div>
            <p class="file-name t-body" :title="file.name">{{ file.name }}</p>
            <span class="file-meta t-footnote num">{{ formatBytes(file.sizeBytes) }} · {{ file.date }}</span>
          </motion.div>
        </div>
      </div>

      <!-- 空状态 -->
      <motion.div v-if="!visibleFolders.length && !visibleFiles.length && !showDesktop" class="empty" v-bind="rise(2)">
        <Icon :name="category === 'starred' ? 'star' : 'folder'" :size="40" color="var(--text-3)" />
        <p>{{ emptyTitle }}</p>
        <span>可点击「新建文件夹」，或直接拖拽文件到本页上传</span>
        <UiButton v-if="category !== 'all'" variant="plain" size="sm" @click="category = 'all'">查看全部</UiButton>
      </motion.div>
      </template>
    </template>

    <!-- 组件库 #15 悬浮按钮：右下角快捷新建 / 上传 -->
    <MotionComp class="files-fab" comp="app-fab" :patches="fabPatches" @ready="onFabReady" />

    <!-- 拖拽上传提示层 -->
    <AnimatePresence>
      <motion.div v-if="dragActive" class="drag-overlay" v-bind="variants.overlay">
        <motion.div class="drag-box" v-bind="variants.dialog">
          <div class="drag-icon"><Icon name="upload" :size="30" color="var(--on-accent)" /></div>
          <p class="drag-title t-title2">松开鼠标，上传文件到当前文件夹</p>
          <span class="drag-sub t-footnote">{{ currentFolderName }}（保存在本机 IndexedDB）</span>
        </motion.div>
      </motion.div>
    </AnimatePresence>

    <!-- 预览抽屉（传 computed 最新对象，重命名/移动后自动同步） -->
    <FilePreviewDrawer
      v-if="previewFile"
      :file="previewFile"
      :starred="previewFile.starred"
      @close="closePreview"
      @toggle-star="onToggleStar"
      @rename="openRename"
      @move="openMove"
      @delete="openDelete"
    />

    <!-- 磁盘文件预览抽屉（此电脑模式，只读） -->
    <DiskPreview v-if="diskPreview" :file="diskPreview" @close="diskPreview = null" />

    <!-- 新建文件夹 -->
    <UiDialog :open="activeModal === 'create'" title="新建文件夹" :description="'位置：' + currentPathText" @update:open="onDialogOpen">
      <div class="ui-field">
        <input
          ref="modalInput"
          v-model="inputValue"
          class="ui-input"
          placeholder="请输入文件夹名称"
          aria-label="文件夹名称"
          maxlength="80"
          @keyup.enter="submitCreate"
        />
        <p v-if="formError" class="form-error t-footnote" role="alert">{{ formError }}</p>
      </div>
      <template #actions>
        <UiButton variant="plain" @click="closeModal">取消</UiButton>
        <UiButton variant="primary" :disabled="!inputValue.trim()" :loading="submitting" @click="submitCreate">创建</UiButton>
      </template>
    </UiDialog>

    <!-- 重命名 -->
    <UiDialog :open="activeModal === 'rename'" title="重命名" :description="renameDesc" @update:open="onDialogOpen">
      <div class="ui-field">
        <input
          ref="modalInput"
          v-model="inputValue"
          class="ui-input"
          placeholder="请输入新名称"
          aria-label="新名称"
          maxlength="120"
          @keyup.enter="submitRename"
        />
        <p v-if="formError" class="form-error t-footnote" role="alert">{{ formError }}</p>
      </div>
      <template #actions>
        <UiButton variant="plain" @click="closeModal">取消</UiButton>
        <UiButton variant="primary" :disabled="!inputValue.trim()" :loading="submitting" @click="submitRename">保存</UiButton>
      </template>
    </UiDialog>

    <!-- 移动到 -->
    <UiDialog :open="activeModal === 'move'" title="移动到…" :description="moveDesc" @update:open="onDialogOpen">
      <div class="move-list" role="listbox" aria-label="目标位置">
        <button
          v-for="opt in moveOptions"
          :key="opt.id"
          class="move-opt"
          :class="{ on: moveTargetId === opt.id, disabled: moveTarget && opt.id === moveTarget.parentId }"
          role="option"
          :aria-selected="moveTargetId === opt.id"
          @click="moveTargetId = opt.id"
        >
          <Icon name="folder" :size="16" :color="opt.id === 'root' ? 'var(--accent)' : 'var(--ink-2)'" />
          <span class="move-path truncate" :title="opt.label">{{ opt.label }}</span>
          <span v-if="moveTarget && opt.id === moveTarget.parentId" class="move-tag t-footnote">当前</span>
          <Icon v-else-if="moveTargetId === opt.id" name="check" :size="15" color="var(--accent)" />
        </button>
        <div v-if="!moveOptions.length" class="move-empty t-footnote">没有可选的目标文件夹</div>
      </div>
      <p v-if="formError" class="form-error t-footnote" role="alert">{{ formError }}</p>
      <template #actions>
        <UiButton variant="plain" @click="closeModal">取消</UiButton>
        <UiButton
          variant="primary"
          :disabled="!moveTargetId || (moveTarget && moveTargetId === moveTarget.parentId)"
          :loading="submitting"
          @click="submitMove"
        >
          移动到此
        </UiButton>
      </template>
    </UiDialog>

    <!-- 删除确认（Apple Alert） -->
    <UiDialog :open="activeModal === 'delete'" alert overlay-id="file-modal" title="确认删除" @update:open="onDialogOpen">
      <p><b class="delete-name">「{{ deleteTarget ? deleteTarget.name : '' }}」</b> {{ deleteDescText }}</p>
      <template #actions>
        <UiButton variant="plain" @click="closeModal">取消</UiButton>
        <UiButton variant="plain" class="danger" :loading="submitting" @click="submitDelete">删除</UiButton>
      </template>
    </UiDialog>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import Icon from '../components/Icon.vue'
import MotionComp from '../motion/MotionComp.vue'
import FileRow from '../components/files/FileRow.vue'
import FilePreviewDrawer from '../components/files/FilePreviewDrawer.vue'
import DiskPreview from '../components/files/DiskPreview.vue'
import { motion, AnimatePresence } from 'motion-v'
import { DropdownMenuItem, DropdownMenuSeparator } from 'reka-ui'
import { spring, variants } from '../animation/presets.js'
import BlurText from '../components/ui/BlurText.vue'
import UiButton from '../components/ui/UiButton.vue'
import UiIconButton from '../components/ui/UiIconButton.vue'
import UiDialog from '../components/ui/UiDialog.vue'
import UiMenu from '../components/ui/UiMenu.vue'
import UiTabs from '../components/ui/UiTabs.vue'
import {
  useFileStore,
  getTypeMeta,
  formatBytes,
} from '../services/fileStore.js'
import { listDrives, listDir, listDesktop, rawUrl, extTypeOf, driveTypeLabel, dateText } from '../services/diskFs.js'
import { useToast } from '../composables/useToast.js'

const {
  items,
  ready,
  init,
  childrenOf,
  uploadFiles,
  createFolder,
  renameItem,
  moveItem,
  deleteItems,
  toggleStar,
  getObjectUrl,
  revokeAllUrls,
  getPreviewText,
  pathOf,
  getDescendantIds,
} = useFileStore()

const { toast } = useToast()

/* 页面内容错落入场：逐块上浮，按出现顺序给 30ms 间隔 */
function rise(i = 0) {
  return {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0, transition: { ...spring.snappy, delay: i * 0.03 } },
  }
}

const categories = [
  { value: 'all', label: '全部' },
  { value: 'doc', label: '文档' },
  { value: 'image', label: '图片' },
  { value: 'video', label: '视频' },
  { value: 'audio', label: '音频' },
  { value: 'zip', label: '压缩包' },
  { value: 'starred', label: '收藏' },
]
const DOC_TYPES = ['doc', 'pdf', 'sheet', 'text', 'ppt']
const VIEW_KEY = 'aitab-files-view-mode'

function readViewMode() {
  try {
    const v = localStorage.getItem(VIEW_KEY)
    return v === 'grid' || v === 'list' ? v : 'list'
  } catch {
    return 'list'
  }
}

const keyword = ref('')
const category = ref('all')
const viewMode = ref(readViewMode())
const currentId = ref('root')
const viewEl = ref(null)
const fileInput = ref(null)
const modalInput = ref(null)

/* ---------------- 设备与驱动器（电脑磁盘 / U 盘只读浏览） ---------------- */
const DRIVE_SHORT = { 2: 'U 盘', 3: '本地磁盘', 4: '网络磁盘', 5: '光盘驱动器', 6: 'RAM 磁盘' }
const DRIVE_ICONS = { 2: 'usb', 4: 'hdd-network', 5: 'disc' }

function driveIcon(type) {
  return DRIVE_ICONS[Number(type)] || 'hdd'
}
function driveName(d) {
  const base = d.volume || DRIVE_SHORT[Number(d.type)] || '磁盘'
  return base + ' (' + d.letter + ')'
}
function driveUsedPct(d) {
  if (!(d.size > 0)) return 0
  const pct = Math.round(((d.size - d.free) / d.size) * 100)
  return Math.min(100, Math.max(0, pct))
}
function driveMetaText(d) {
  if (d.size > 0) return formatBytes(d.free) + ' 可用，共 ' + formatBytes(d.size)
  return driveTypeLabel(d.driveType)
}

const drives = ref([])
const drivesLoading = ref(false)
const drivesError = ref('')
let drivesSeq = 0

const diskPath = ref('') // '' = 未进入磁盘（浏览我的文件）
const diskLoading = ref(false)
const diskError = ref('')
const diskEntries = ref([]) // 当前磁盘目录条目
const diskPreview = ref(null)
let diskSeq = 0

/* ---------------- 桌面索引（只读，我的文件根目录展示，文件夹优先） ---------------- */
const desktopPath = ref('')
const desktopEntries = ref([])
const desktopLoading = ref(false)
const desktopError = ref('')
const desktopMissing = ref(false)
let desktopSeq = 0

async function reloadDesktop() {
  const seq = ++desktopSeq
  desktopLoading.value = true
  desktopError.value = ''
  desktopMissing.value = false
  try {
    const r = await listDesktop()
    if (seq !== desktopSeq) return
    if (!r.ok) throw new Error(r.error || '读取失败')
    desktopPath.value = r.path || ''
    desktopMissing.value = Boolean(r.missing)
    desktopEntries.value = Array.isArray(r.entries) ? r.entries : []
  } catch (e) {
    if (seq !== desktopSeq) return
    desktopEntries.value = []
    desktopPath.value = ''
    desktopError.value = (e && e.message) || '读取失败'
  } finally {
    if (seq === desktopSeq) desktopLoading.value = false
  }
}

/** 桌面索引只在「我的文件」根目录展示；进入本机资料库子文件夹或磁盘后隐藏 */
const showDesktop = computed(() => !inDisk.value && currentId.value === 'root')
const desktopFolders = computed(() => {
  if (!showDesktop.value) return []
  // 收藏分类只属于本机资料库，桌面不参与
  if (category.value !== 'all') return []
  return desktopEntries.value.filter((e) => e.isDir)
})
const desktopFiles = computed(() => {
  if (!showDesktop.value) return []
  if (category.value === 'starred') return []
  return desktopEntries.value.filter((e) => {
    if (e.isDir) return false
    switch (category.value) {
      case 'all': return true
      case 'doc': return DOC_TYPES.includes(extTypeOf(e.name))
      default: return extTypeOf(e.name) === category.value
    }
  })
})
/** 搜索模式下桌面命中项（文件夹在前） */
const desktopSearchResults = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw || inDisk.value) return []
  return desktopEntries.value.filter((e) => e.name.toLowerCase().includes(kw))
})
const totalSearchCount = computed(() => searchResults.value.length + desktopSearchResults.value.length)

const inDisk = computed(() => Boolean(diskPath.value))
const currentDrive = computed(() => {
  const m = /^([A-Za-z]:)/.exec(diskPath.value)
  return m ? m[1].toUpperCase() : ''
})

const pcCrumbs = computed(() => {
  const list = []
  const p = diskPath.value
  if (!p) return list
  const m = /^([A-Za-z]:\\?)(.*)$/.exec(p)
  if (!m) return list
  let acc = m[1].endsWith('\\') ? m[1] : m[1] + '\\'
  list.push({ name: acc.replace(/\\$/, ''), path: acc })
  for (const seg of m[2].split('\\').filter(Boolean)) {
    acc = acc.endsWith('\\') ? acc + seg : acc + '\\' + seg
    list.push({ name: seg, path: acc })
  }
  return list
})

const diskFiltered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return diskEntries.value
  return diskEntries.value.filter((e) => e.name.toLowerCase().includes(kw))
})

async function reloadDrives() {
  const seq = ++drivesSeq
  drivesLoading.value = true
  drivesError.value = ''
  try {
    const r = await listDrives()
    if (seq !== drivesSeq) return
    if (!r.ok) throw new Error(r.error || '无法枚举磁盘')
    drives.value = r.drives.map((d) => ({
      name: driveName(d),
      path: d.letter.endsWith('\\') ? d.letter : d.letter + '\\',
      letter: d.letter.toUpperCase(),
      driveType: d.type,
      size: d.size,
      free: d.free,
    }))
  } catch (e) {
    if (seq !== drivesSeq) return
    drives.value = []
    drivesError.value = (e && e.message) || '无法读取磁盘列表'
  } finally {
    if (seq === drivesSeq) drivesLoading.value = false
  }
}

async function reloadDisk() {
  if (!diskPath.value) {
    diskEntries.value = []
    return
  }
  const seq = ++diskSeq
  diskLoading.value = true
  diskError.value = ''
  try {
    const r = await listDir(diskPath.value)
    if (seq !== diskSeq) return
    if (!r.ok) throw new Error(r.error || '读取失败')
    diskEntries.value = r.entries
  } catch (e) {
    if (seq !== diskSeq) return
    diskEntries.value = []
    diskError.value = (e && e.message) || '读取失败'
  } finally {
    if (seq === diskSeq) diskLoading.value = false
  }
}

function goDisk(p) {
  if (p === diskPath.value) {
    reloadDisk()
    return
  }
  diskPath.value = p
  keyword.value = ''
  if (viewEl.value) viewEl.value.scrollTop = 0
  reloadDisk()
}

function goLib() {
  if (!diskPath.value) return
  diskPath.value = ''
  diskEntries.value = []
  diskError.value = ''
  keyword.value = ''
  if (viewEl.value) viewEl.value.scrollTop = 0
}

function onDiskOpen(ent) {
  if (ent.isDir) return goDisk(ent.path)
  diskPreview.value = ent
}

function diskDownload(ent) {
  if (!ent || ent.isDir) return
  const a = document.createElement('a')
  a.href = rawUrl(ent.path) + '&dl=1'
  a.download = ent.name
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  toast('已开始下载', 'success')
}

function diskMeta(ent) {
  if (ent.isDir) return { icon: 'folder', color: 'var(--ink)' }
  return getTypeMeta(extTypeOf(ent.name))
}

function diskMetaText(ent) {
  if (ent.isDir) return '文件夹'
  return formatBytes(ent.size) + ' · ' + dateText(ent.mtimeMs)
}

const previewId = ref(null)
const folderMenuId = ref('')
const activeModal = ref('')
const inputValue = ref('')
const formError = ref('')
const submitting = ref(false)
const renameTarget = ref(null)
const moveTarget = ref(null)
const moveTargetId = ref('root')
const deleteTarget = ref(null)

const dragActive = ref(false)
let dragDepth = 0

const previewFile = computed(() =>
  items.value.find((it) => it.id === previewId.value && !it.isFolder) || null
)
// 搜索结果屏只属于「我的文件」；磁盘模式关键字就地过滤目录列表
const isSearching = computed(() => !inDisk.value && keyword.value.trim().length > 0)

const crumbs = computed(() => {
  const chain = [{ id: 'root', name: '我的文件' }]
  const rev = []
  const seen = new Set()
  let cur = currentId.value === 'root'
    ? null
    : items.value.find((it) => it.id === currentId.value && it.isFolder)
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    rev.unshift({ id: cur.id, name: cur.name })
    if (!cur.parentId || cur.parentId === 'root') break
    cur = items.value.find((it) => it.id === cur.parentId && it.isFolder)
  }
  return chain.concat(rev)
})
const currentFolderName = computed(() => crumbs.value[crumbs.value.length - 1].name)
const currentPathText = computed(() => crumbs.value.map((c) => c.name).join(' / '))

const node = computed(() => childrenOf(currentId.value))
const visibleFolders = computed(() => {
  if (category.value === 'all') return node.value.folders
  if (category.value === 'starred') return node.value.folders.filter((f) => f.starred)
  return []
})
const visibleFiles = computed(() => {
  return node.value.files.filter((f) => {
    switch (category.value) {
      case 'all': return true
      case 'doc': return DOC_TYPES.includes(f.type)
      case 'starred': return Boolean(f.starred)
      default: return f.type === category.value
    }
  })
})
const emptyTitle = computed(() => {
  if (category.value === 'starred') return '当前目录还没有收藏的文件'
  if (category.value !== 'all') return '当前目录下没有该分类的文件'
  return '这个文件夹还是空的'
})

const searchResults = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return []
  return items.value
    .filter((it) => it.name.toLowerCase().includes(kw))
    .slice()
    .sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1
      return a.name.localeCompare(b.name, 'zh-CN')
    })
})

const moveOptions = computed(() => {
  if (!moveTarget.value) return []
  const exclude = new Set([moveTarget.value.id])
  if (moveTarget.value.isFolder) {
    for (const id of getDescendantIds(moveTarget.value.id)) exclude.add(id)
  }
  const folders = items.value.filter((it) => it.isFolder && !exclude.has(it.id))
  const opts = [{ id: 'root', label: '我的文件（根目录）' }]
  const mapped = folders
    .map((f) => ({ id: f.id, label: pathOf(f.id), depth: pathOf(f.id).split(' / ').length - 2 }))
    .sort((a, b) => a.depth - b.depth || a.label.localeCompare(b.label, 'zh-CN'))
  return opts.concat(mapped)
})

const renameDesc = computed(() => {
  const t = renameTarget.value
  if (!t) return ''
  return t.isFolder ? '输入新的文件夹名称' : '不填扩展名将自动保留原扩展名（.' + extOf(t.name) + '）'
})
const moveDesc = computed(() => (moveTarget.value ? '选择「' + moveTarget.value.name + '」的目标位置' : ''))

const deleteDescText = computed(() => {
  if (!deleteTarget.value) return ''
  if (deleteTarget.value.isFolder) {
    const n = getDescendantIds(deleteTarget.value.id).size
    return n > 0
      ? '该文件夹内有 ' + n + ' 个子项目将一并删除，删除后无法恢复。'
      : '这是一个空文件夹，删除后无法恢复。'
  }
  return '删除后文件将从本机资料库中移除，此操作无法恢复。'
})

function extOf(name = '') {
  const idx = name.lastIndexOf('.')
  return idx > 0 ? name.slice(idx + 1) : ''
}


function setViewMode(mode) {
  viewMode.value = mode
  try { localStorage.setItem(VIEW_KEY, mode) } catch {}
}

function enterFolder(folder) {
  if (!folder || !folder.isFolder) return
  currentId.value = folder.id
  category.value = 'all'
  folderMenuId.value = ''
}
function openSearchFolder(folder) {
  keyword.value = ''
  currentId.value = folder.id
  category.value = 'all'
}
function jumpTo(crumb) {
  currentId.value = crumb.id
  folderMenuId.value = ''
}

function openPreview(file) {
  if (!file || file.isFolder) {
    if (file) enterFolder(file)
    return
  }
  if (viewEl.value) viewEl.value.scrollTop = 0
  previewId.value = file.id
}
function closePreview() {
  previewId.value = null
}

async function onToggleStar(id) {
  const starredNow = await toggleStar(id)
  if (starredNow !== undefined) {
    toast(starredNow ? '已加入收藏' : '已取消收藏', 'success')
  }
}

async function downloadItem(file) {
  if (!file || file.isFolder) return
  const url = getObjectUrl(file)
  if (!url) return
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  toast('已开始下载', 'success')
}

async function shareItem(file) {
  if (!file) return
  let summary = ''
  try {
    const t = await getPreviewText(file)
    summary = (t || '').trim().slice(0, 120)
  } catch {}
  const info = '文件名：' + file.name + '\n大小：' + formatBytes(file.sizeBytes) + (summary ? '\n摘要：' + summary : '')
  if (navigator.share) {
    try {
      await navigator.share({ title: file.name, text: info })
      return
    } catch (e) {
      if (e && e.name === 'AbortError') return
    }
  }
  try {
    await navigator.clipboard.writeText(info)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = info
    document.body.appendChild(ta)
    ta.select()
    try { document.execCommand('copy') } catch {}
    document.body.removeChild(ta)
  }
  toast('文件信息已复制，本地文件可下载后发送给同事')
}

/* ---------------- 弹窗统一控制 ---------------- */
async function focusModalInput() {
  // 弹窗内容经 Portal + AnimatePresence 挂载，比普通 nextTick 晚一帧
  await nextTick()
  await new Promise((r) => requestAnimationFrame(r))
  if (modalInput.value) {
    modalInput.value.focus()
    modalInput.value.select()
  }
}
function openCreateFolder() {
  folderMenuId.value = ''
  inputValue.value = ''
  formError.value = ''
  activeModal.value = 'create'
  focusModalInput()
}
function openRename(item) {
  folderMenuId.value = ''
  renameTarget.value = item
  if (item.isFolder) {
    inputValue.value = item.name
  } else {
    const dot = item.name.lastIndexOf('.')
    inputValue.value = dot > 0 ? item.name.slice(0, dot) : item.name
  }
  formError.value = ''
  activeModal.value = 'rename'
  focusModalInput()
}
function openMove(item) {
  folderMenuId.value = ''
  moveTarget.value = item
  const opts = computeInitialMoveOptions(item)
  moveTargetId.value = opts.length ? opts[0].id : ''
  formError.value = ''
  activeModal.value = 'move'
}
function computeInitialMoveOptions(item) {
  const exclude = new Set([item.id])
  if (item.isFolder) {
    for (const id of getDescendantIds(item.id)) exclude.add(id)
  }
  const all = [{ id: 'root' }].concat(
    items.value.filter((it) => it.isFolder && !exclude.has(it.id)).map((f) => ({ id: f.id }))
  )
  const nonCurrent = all.filter((o) => o.id !== item.parentId)
  return nonCurrent.length ? nonCurrent : all
}
function openDelete(item) {
  folderMenuId.value = ''
  deleteTarget.value = item
  activeModal.value = 'delete'
}
function closeModal() {
  activeModal.value = ''
  formError.value = ''
  renameTarget.value = null
  moveTarget.value = null
  deleteTarget.value = null
}

function folderAction(folder, action) {
  folderMenuId.value = ''
  if (action === 'open') return enterFolder(folder)
  if (action === 'star') return onToggleStar(folder.id)
  if (action === 'rename') return openRename(folder)
  if (action === 'move') return openMove(folder)
  if (action === 'delete') return openDelete(folder)
}

async function submitCreate() {
  const name = inputValue.value.trim()
  if (!name || submitting.value) return
  submitting.value = true
  try {
    await createFolder(name, currentId.value)
    closeModal()
    toast('已新建文件夹「' + name + '」', 'success')
  } catch (e) {
    formError.value = (e && e.message) || '创建失败，请重试'
  } finally {
    submitting.value = false
  }
}

async function submitRename() {
  const name = inputValue.value.trim()
  if (!name || !renameTarget.value || submitting.value) return
  submitting.value = true
  try {
    const updated = await renameItem(renameTarget.value.id, name)
    closeModal()
    if (updated) toast('已重命名为「' + updated.name + '」', 'success')
  } catch (e) {
    formError.value = (e && e.message) || '重命名失败'
  } finally {
    submitting.value = false
  }
}

async function submitMove() {
  if (!moveTarget.value || !moveTargetId.value || submitting.value) return
  const item = moveTarget.value
  const dest = moveTargetId.value
  if (dest === item.parentId) {
    closeModal()
    return
  }
  submitting.value = true
  try {
    const ok = await moveItem(item.id, dest)
    if (!ok) {
      formError.value = '无法移动到该位置（不能移动到自身或其子孙文件夹内）'
      return
    }
    closeModal()
    toast('已移动到 ' + pathOf(dest), 'success')
  } catch (e) {
    formError.value = (e && e.message) || '移动失败'
  } finally {
    submitting.value = false
  }
}

async function submitDelete() {
  if (!deleteTarget.value || submitting.value) return
  submitting.value = true
  try {
    await deleteItems([deleteTarget.value.id])
    closeModal()
    toast('已删除', 'success')
  } catch (e) {
    formError.value = (e && e.message) || '删除失败'
  } finally {
    submitting.value = false
  }
}

/* ---------------- 上传与拖拽 ---------------- */
function triggerUpload() {
  if (fileInput.value) fileInput.value.click()
}
async function handleFiles(fileList) {
  const files = Array.from(fileList || [])
  if (!files.length) return
  if (!ready.value) await init()
  try {
    const added = await uploadFiles(files, currentId.value)
    if (category.value !== 'all') category.value = 'all'
    toast('已上传 ' + added.length + ' 个文件', 'success')
  } catch (e) {
    toast('上传失败：' + ((e && e.message) || '存储空间不足'), 'error')
  }
}
function onFileChange(e) {
  handleFiles(e.target.files)
  e.target.value = ''
}
function hasDragFiles(e) {
  const types = e.dataTransfer && e.dataTransfer.types
  return Boolean(types && Array.from(types).includes('Files'))
}
function onDragEnter(e) {
  if (!hasDragFiles(e)) return
  e.preventDefault()
  dragDepth++
  dragActive.value = true
}
function onDragOver(e) {
  if (!hasDragFiles(e)) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
}
function onDragLeave(e) {
  if (!hasDragFiles(e)) return
  e.preventDefault()
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) dragActive.value = false
}
function onDrop(e) {
  e.preventDefault()
  dragDepth = 0
  dragActive.value = false
  if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
    handleFiles(e.dataTransfer.files)
  }
}

/* ---------------- 生命周期与状态联动 ---------------- */
watch(previewFile, (pf) => {
  if (previewId.value && !pf) previewId.value = null
})

watch(
  [previewFile, activeModal],
  ([pf, modal]) => {
    if (!viewEl.value) return
    if (pf || modal) viewEl.value.style.overflow = 'hidden'
    else viewEl.value.style.overflow = ''
  },
  { immediate: true }
)

watch(items, () => {
  if (currentId.value !== 'root') {
    const exists = items.value.some((it) => it.id === currentId.value && it.isFolder)
    if (!exists) currentId.value = 'root'
  }
})

/* 弹窗走 UiDialog：Escape（只关最上层）与焦点圈定由 reka-ui + 浮层栈处理 */
function onDialogOpen(v) {
  if (!v) closeModal()
}

/* ---------- 组件库接入：展开工具条 / 悬浮按钮 ---------- */
const toolbarPatches = [
  {
    sel: '.td-tools button:nth-of-type(1)',
    attr: { 'aria-label': '上传文件' },
    html: '<i class="bi bi-upload" aria-hidden="true"></i>',
  },
  {
    sel: '.td-tools button:nth-of-type(2)',
    attr: { 'aria-label': '新建文件夹' },
    html: '<i class="bi bi-folder-plus" aria-hidden="true"></i>',
  },
  {
    sel: '.td-tools button:nth-of-type(3)',
    attr: { 'aria-label': '只看收藏' },
    html: '<i class="bi bi-star-fill" aria-hidden="true"></i>',
  },
  { sel: '.td-in', attr: { placeholder: '搜索全部文件', 'aria-label': '搜索全部文件' } },
  { sel: '.td-chip', index: 0, text: '课件' },
  { sel: '.td-chip', index: 1, text: '试卷' },
  { sel: '.td-chip', index: 2, text: '通知' },
]
let toolbarRoot = null
function onToolbarReady(root) {
  toolbarRoot = root
  const input = root.querySelector('.td-in')
  const st = root.querySelector('.td-st')
  if (!input) return
  // 组件自带的 run() 会写演示用的结果数，这里用真实搜索结果覆盖
  const syncStatus = () => {
    if (!st) return
    const v = input.value.trim()
    st.textContent = v
      ? inDisk.value
        ? `当前磁盘位置匹配 ${diskFiltered.value.length} 个项目`
        : `找到 ${totalSearchCount.value} 个与「${v}」相关的项目`
      : '点放大镜，原地展开搜索'
  }
  input.value = keyword.value
  input.addEventListener('input', () => {
    keyword.value = input.value
    syncStatus()
  })
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target === input) setTimeout(syncStatus, 0)
  })
  root.querySelectorAll('.td-chip').forEach((chip) =>
    chip.addEventListener('click', () => {
      keyword.value = chip.textContent
      setTimeout(syncStatus, 0)
    }),
  )
  root.querySelector('.td-back')?.addEventListener('click', () => {
    keyword.value = ''
  })
  root.querySelector('.td-clear')?.addEventListener('click', () => {
    keyword.value = ''
  })
  const tools = [...root.querySelectorAll('.td-tools .td-b')]
  tools[0]?.addEventListener('click', () => triggerUpload())
  tools[1]?.addEventListener('click', () => openCreateFolder())
  tools[2]?.addEventListener('click', () => {
    category.value = 'starred'
  })
  syncStatus()
}
watch(keyword, (v) => {
  const input = toolbarRoot?.querySelector('.td-in')
  if (input && input.value !== v) input.value = v
})

const fabPatches = [
  { sel: '.fb-item', index: 0, attr: { 'data-a': '上传文件' } },
  { sel: '.fb-item .fb-lb', index: 0, text: '上传文件' },
  { sel: '.fb-item', index: 1, attr: { 'data-a': '新建文件夹' } },
  { sel: '.fb-item .fb-lb', index: 1, text: '新建文件夹' },
  { sel: '.fb-item', index: 2, attr: { 'data-a': '只看收藏' } },
  { sel: '.fb-item .fb-lb', index: 2, text: '只看收藏' },
]
function onFabReady(root) {
  if (typeof root.fbSet === 'function') root.fbSet(false)
  const items = [...root.querySelectorAll('.fb-item')]
  items[0]?.addEventListener('click', () => triggerUpload())
  items[1]?.addEventListener('click', () => openCreateFolder())
  items[2]?.addEventListener('click', () => {
    category.value = 'starred'
  })
}

onMounted(async () => {
  await init()
  // 设备与驱动器常驻页面上方，挂载即读取磁盘列表；同时索引本机桌面
  reloadDrives()
  reloadDesktop()
})

onUnmounted(() => {
  revokeAllUrls()
})
</script>

<style scoped>
/* 隐藏文件选择框：不占布局、不可交互，仅由 triggerUpload() 触发 */
.visually-hidden-input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

/* ---------- 页头：标题块 + 展开工具条底边共线 ---------- */
.head {
  flex: none;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--g3);
  margin-bottom: var(--g4);
}
.head-text {
  min-width: 0;
}
.page-sub {
  white-space: nowrap;
}
.files-toolbar {
  flex: none;
}
/* 组件库 #21 展开工具条：扁平化覆写——纸面 + 发丝线，搜索钮信号红方块，去掉投影与回弹 */
.files-toolbar :deep(.td-bar) {
  background: var(--paper);
  box-shadow: inset 0 0 0 1px var(--rule);
  border-radius: var(--r-xl);
  transition: width var(--dur-3) var(--ease-out);
}
.files-toolbar :deep(.td-tools) {
  transition: opacity var(--dur-1) var(--ease-out-quart), transform var(--dur-3) var(--ease-out);
}
.files-toolbar :deep(.td-find) {
  transition: opacity var(--dur-1) var(--ease-out-quart), transform var(--dur-3) var(--ease-out), visibility 0s var(--dur-3);
}
.files-toolbar :deep(.td-b) {
  border-radius: var(--r-lg);
  transition: background var(--dur-1) var(--ease-out-quart), transform var(--dur-1) var(--ease-out-quart);
}
.files-toolbar :deep(.td-b:active) {
  transform: scale(var(--press-scale));
}
.files-toolbar :deep(.td-search) {
  background: var(--accent);
  color: var(--on-accent);
  box-shadow: none;
}
@media (hover: hover) {
  .files-toolbar :deep(.td-search:hover) {
    background: var(--accent);
    opacity: 0.88;
  }
}
.files-toolbar :deep(.td-dot) {
  background: var(--accent);
  box-shadow: 0 0 0 2px var(--paper);
}
.files-toolbar :deep(.td-chip) {
  background: var(--paper-2);
  box-shadow: inset 0 0 0 1px var(--rule);
  border-radius: var(--r-pill);
}
.files-toolbar :deep(.td-chip:hover) {
  color: var(--accent-text);
}
.files-toolbar :deep(.td-clear) {
  transition: opacity var(--dur-1) var(--ease-out-quart), transform var(--dur-2) var(--ease-out);
}

/* ---------- 分类页签 + 视图切换（同一行，高度都是控件 lg 档） ---------- */
.toolbar {
  display: flex;
  align-items: center;
  gap: var(--g2);
  flex: none;
}
.cat-tabs {
  flex: 1 1 0;
  min-width: 0;
}
.cat-tabs :deep(.ui-tabs-trigger) {
  padding: 0 var(--g1);
}
/* 分段控件：36 = 2 + 32 + 2；指示条按自身宽度平移到第二档 */
.seg {
  position: relative;
  flex: none;
  display: flex;
  gap: 0;
  height: var(--ctl-lg);
  padding: var(--gh);
  border-radius: var(--r-xl);
  background: var(--surface-inset);
}
.seg-ind {
  position: absolute;
  top: var(--gh);
  left: var(--gh);
  width: calc(50% - var(--gh));
  height: calc(100% - var(--gh) * 2);
  border-radius: var(--r-lg);
  background: var(--paper);
  box-shadow: inset 0 0 0 1px var(--rule);
}
.seg-btn {
  position: relative;
  width: var(--ctl-lg);
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--r-lg);
  color: var(--text-3);
  outline: none;
  transition: color var(--dur-2) ease;
}
.seg-btn.on {
  color: var(--text-1);
}

/* ---------- 设备与驱动器：资源管理器信息结构 + Swiss 发丝线 / 单一墨色 ---------- */
.drives {
  flex: none;
  margin-bottom: var(--g4);
}
.sec-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--g2);
  padding-top: var(--g2);
  border-top: 2px solid var(--rule-strong);
  margin-bottom: var(--g3);
}
.sec-count {
  font-size: var(--t-micro);
  line-height: var(--lh-micro);
  letter-spacing: 0.04em;
  color: var(--ink-2);
}
.drive-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--g3);
}
.drive-card {
  display: flex;
  align-items: flex-start;
  gap: var(--g2);
  min-height: var(--hit);
  padding: var(--g3);
  text-align: left;
  color: inherit;
  background: var(--paper-2);
  border-radius: var(--r-2xl);
  outline: none;
  transition: background var(--dur-1) var(--ease-out-quart);
}
@media (hover: hover) {
  .drive-card:hover {
    background: var(--paper-3);
  }
}
.drive-card:active {
  transform: scale(var(--press-scale));
}
.drive-card.on {
  box-shadow: inset 0 0 0 2px var(--rule-strong);
}
.drive-ico {
  flex: none;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ink);
}
.drive-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.drive-name {
  font-size: var(--t-callout);
  line-height: var(--lh-callout);
  font-weight: var(--fw-semibold);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.drive-bar {
  display: block;
  height: 6px;
  border-radius: var(--r-pill);
  background: var(--paper-4);
  overflow: hidden;
}
.drive-bar-fill {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  background: var(--ink);
  transform-origin: left center;
  transition: transform var(--dur-3) var(--ease-out);
}
.drive-meta {
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--ink-2);
}
.drives-state {
  display: flex;
  align-items: center;
  gap: var(--g2);
  padding: var(--g3) 0;
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--text-3);
}

/* ---------- 面包屑 ---------- */
.pathbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--g1);
  margin: 0 0 var(--g3);
  font-size: var(--t-callout);
  line-height: var(--lh-callout);
}
.crumb-lib {
  display: inline-flex;
  align-items: center;
  gap: var(--gap-icon-sm);
  color: var(--ink);
  font-weight: var(--fw-semibold);
}
.crumb-div {
  flex: none;
  width: 1px;
  height: 14px;
  margin: 0 var(--g1);
  background: var(--rule-strong);
}
.path-refresh {
  margin-left: auto;
}
.crumb {
  color: var(--text-2);
  padding: var(--gh) var(--g2);
  border-radius: var(--r-sm);
  transition: background var(--dur-2) ease;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@media (hover: hover) {
  .crumb:hover {
    background: var(--fill-2);
  }
}
.crumb.current {
  color: var(--text-1);
  font-weight: var(--fw-semibold);
}
.crumb-sep {
  flex: none;
}

/* ---------- 此电脑磁盘行：与资料库行同一几何（40 图标 + 64 高） ---------- */
.disk-row {
  display: flex;
  align-items: center;
  gap: var(--g3);
  width: 100%;
  padding: var(--g3);
  cursor: pointer;
  text-align: left;
  color: inherit;
  outline: none;
  transition: background var(--dur-1) var(--ease-out-quart);
}
@media (hover: hover) {
  .disk-row:hover {
    background: var(--paper-3);
  }
}
.disk-row:active {
  transform: scale(var(--press-scale));
}
.disk-row .row-tile {
  width: 40px;
  height: 40px;
  border-radius: var(--r-xl);
  background: var(--ink);
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.disk-row .row-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gh);
}
.disk-row .row-name {
  font-weight: var(--fw-semibold);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.disk-row .row-meta {
  color: var(--text-3);
}

/* ---------- 文件夹卡片：40 图标 + 上下 12 = 64 高 ---------- */
.folder-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--g3);
}
.folder-card {
  display: flex;
  align-items: center;
  gap: var(--g3);
  padding: var(--g3);
  cursor: pointer;
  text-align: left;
  outline: none;
  transition: background var(--dur-1) var(--ease-out-quart);
}
@media (hover: hover) {
  .folder-card:hover,
  .file-card:hover {
    background: var(--paper-3);
  }
}
.folder-card:active,
.file-card:active {
  transform: scale(var(--press-scale));
}
.folder-tile {
  width: 40px;
  height: 40px;
  border-radius: var(--r-xl);
  background: var(--ink);
  color: var(--paper);
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.folder-info {
  flex: 1;
  min-width: 0;
}
.folder-name {
  font-weight: var(--fw-semibold);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.folder-count {
  color: var(--text-3);
  margin-top: var(--gh);
  display: block;
}

/* ---------- 桌面索引：我的文件根目录展示本机桌面（只读，文件夹优先） ---------- */
.desk-sec {
  flex: none;
}
.desk-head {
  align-items: center;
}
.desk-head-main {
  display: flex;
  align-items: baseline;
  gap: var(--g2);
  min-width: 0;
  flex: 1;
}
.desk-head-main .eyebrow {
  flex: none;
}
.desk-path {
  min-width: 0;
  font-size: var(--t-micro);
  line-height: var(--lh-micro);
  letter-spacing: 0.02em;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.desk-head-side {
  display: flex;
  align-items: center;
  gap: var(--g1);
  flex: none;
}
.desk-folder,
.desk-file-card {
  width: 100%;
  border: 0;
  font: inherit;
  color: inherit;
  text-align: left;
}
.desk-files {
  margin-top: 0;
}
.desk-empty {
  padding: var(--g3) var(--g3) var(--g4);
  color: var(--text-3);
}
.search-label {
  margin-top: var(--g3);
}
.lib-label {
  margin-top: var(--g4);
}

/* ---------- 文件 ---------- */
.section-label {
  margin: var(--g4) var(--g3) var(--g2);
  font-size: var(--t-micro);
  line-height: var(--lh-micro);
  font-weight: var(--fw-medium);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-2);
}
.file-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--g3);
}
.file-card {
  padding: var(--g3);
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--g2);
  cursor: pointer;
  outline: none;
  transition: background var(--dur-1) var(--ease-out-quart);
}
.file-card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}
.file-tile {
  width: 44px;
  height: 44px;
  border-radius: var(--r-xl);
  background: var(--ink);
  color: var(--paper);
  display: flex;
  align-items: center;
  justify-content: center;
}
.grid-star {
  margin: calc(var(--g2) * -1) calc(var(--g2) * -1) 0 0;
}
.grid-star.active {
  color: var(--accent-text);
}
.file-name {
  font-weight: var(--fw-semibold);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-all;
  min-height: calc(var(--lh-body) * 2);
}
.file-meta {
  color: var(--text-3);
}

/* ---------- 搜索结果头 / 空状态 ---------- */
.search-meta {
  display: flex;
  align-items: center;
  gap: var(--g2);
  margin-bottom: var(--g3);
  font-size: var(--t-body);
  color: var(--text-2);
}
.search-meta b {
  color: var(--accent-text);
  font-weight: var(--fw-semibold);
}
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--g2);
  color: var(--text-2);
  padding: var(--g8) 0 var(--g6);
}
.empty p {
  font-size: var(--t-title3);
  font-weight: var(--fw-semibold);
  line-height: var(--lh-title3);
}
.empty span {
  font-size: var(--t-footnote);
  color: var(--text-3);
}
.empty :deep(.ui-btn) {
  margin-top: var(--g2);
}
.files-loading {
  gap: var(--g3);
}

/* ---------- 拖拽提示层 ---------- */
.drag-overlay {
  position: absolute;
  inset: 0;
  z-index: var(--z-overlay);
  background: color-mix(in oklch, var(--accent) 10%, var(--paper));
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.drag-box {
  width: 80%;
  padding: var(--g6) var(--g5);
  border-radius: var(--r-4xl);
  background: var(--paper);
  border: 2px dashed var(--accent);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--g3);
  text-align: center;
}
.drag-icon {
  width: 64px;
  height: 64px;
  border-radius: var(--r-2xl);
  background: var(--accent);
  color: var(--on-accent);
  display: flex;
  align-items: center;
  justify-content: center;
}
.drag-title {
  font-weight: var(--fw-bold);
  color: var(--text-1);
}
.drag-sub {
  color: var(--text-3);
}

/* ---------- 弹窗内 ---------- */
.form-error {
  color: var(--red);
}
.form-error + .form-error,
.move-list + .form-error {
  margin-top: var(--g2);
}
.move-list {
  max-height: 240px;
  overflow-y: auto;
  background: var(--surface-inset);
  border-radius: var(--r-xl);
  padding: var(--g1);
  display: flex;
  flex-direction: column;
  gap: var(--gh);
}
.move-opt {
  display: flex;
  align-items: center;
  gap: var(--g2);
  width: 100%;
  height: var(--ctl-lg);
  padding: 0 var(--g2);
  border-radius: var(--r-md);
  font-size: var(--t-body);
  text-align: left;
  color: var(--text-1);
  transition: background var(--dur-2) ease;
}
@media (hover: hover) {
  .move-opt:hover {
    background: var(--fill-1);
  }
}
.move-opt.on {
  background: var(--surface);
  color: var(--accent-text);
  font-weight: var(--fw-semibold);
}
.move-opt.disabled {
  opacity: 0.5;
}
.move-tag {
  color: var(--text-3);
  background: var(--fill-1);
  padding: var(--gh) var(--g2);
  border-radius: var(--r-pill);
}
.move-empty {
  padding: var(--g4);
  text-align: center;
  color: var(--text-3);
}
.delete-name {
  display: inline-block;
  color: var(--text-1);
  word-break: break-all;
}

/* ---------- 组件库接入的布局适配 ---------- */
/* 悬浮按钮：只保留主按钮与展开动作，组件自带的演示卡片背景隐藏
   （组件 HTML / 脚本 / 动效原样不动，仅做几何与背景适配） */
.files-fab {
  position: sticky;
  bottom: 0;
  z-index: var(--z-dock-fab);
  width: 140px;
  height: 0;
  margin-top: auto;
  margin-left: auto;
  pointer-events: none;
}
.files-fab :deep(.c-app-fab) {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 140px;
  height: 196px;
  background: none;
  box-shadow: none;
  border-radius: 0;
  overflow: visible;
  pointer-events: none;
}
.files-fab :deep(.c-app-fab .fb-bg),
.files-fab :deep(.c-app-fab .fb-mask) {
  display: none;
}
.files-fab :deep(.c-app-fab .fb-main) {
  pointer-events: auto;
  background: var(--accent);
  color: var(--on-accent);
  box-shadow: none;
  transition: transform var(--dur-1) var(--ease-out-quart), background var(--dur-1) var(--ease-out-quart);
}
.files-fab :deep(.c-app-fab .fb-main:active) {
  transform: scale(var(--press-scale));
}
.files-fab :deep(.c-app-fab .fb-lb) {
  background: var(--paper);
  color: var(--ink);
  box-shadow: inset 0 0 0 1px var(--rule-strong);
  border-radius: var(--r-md);
}
.files-fab :deep(.c-app-fab .fb-ci) {
  background: var(--ink);
  color: var(--paper);
  box-shadow: none;
  border-radius: var(--r-xl);
}
.files-fab :deep(.c-app-fab .fb-item) {
  transition: transform var(--dur-3) var(--ease-out), opacity var(--dur-1) var(--ease-out-quart);
}
.files-fab :deep(.c-app-fab.is-open .fb-item) {
  transform: none;
}
.files-fab :deep(.c-app-fab.is-open .fb-dial) {
  pointer-events: auto;
}
</style>
