// SitePass v23.7.350 - speed optimized medium chunk (app-register-share-payment-speed 02/04)
// ---- merged from app-register-share-payment-05.js ----
// SitePass v23.7.350 - app-register-share-payment finer split (05/15)
async function completePendingRegistrationPayment(plan) {
      const localPaymentTestAllowed =
        typeof window.sitePassIsLocalPaymentTestRuntimeV718 === 'function' &&
        window.sitePassIsLocalPaymentTestRuntimeV718() === true;
      if (!localPaymentTestAllowed) {
        alert('실제 결제는 결제대행사(PG) 연동 및 서버 승인검증이 완료되기 전에는 처리할 수 없습니다.');
        return;
      }
      // STEP103_V792_LEGACY_COMPLETION_ROUTE_GUARD
      // 테스트 무료등록의 모든 구형 결제완료 진입점도
      // STEP103 canonical draft upload 경로 하나로 통합한다.
      if (
        window.SITEPASS_TEST_NO_PAYMENT_MODE &&
        typeof completeTestRegistrationInstantly === 'function'
      ) {
        const step103PendingV792 =
          typeof getPendingRegistration === 'function'
            ? getPendingRegistration()
            : null;

        if (!step103PendingV792 || !step103PendingV792.item) {
          alert('결제 대기 중인 등록서류가 없습니다.');
          return false;
        }

        return await completeTestRegistrationInstantly(
          step103PendingV792.item,
          step103PendingV792.paymentTier || 'first'
        );
      }
      if (sitePassRegistrationCompletionBusy) return;
      sitePassRegistrationCompletionBusy = true;
      try {
        const pending = getPendingRegistration();
        if (!pending || !pending.item) { alert('결제 대기 중인 등록서류가 없습니다.'); return; }
        if (!window.SITEPASS_TEST_NO_PAYMENT_MODE && !requirePaymentOwnerVerification('등록 결제')) return;

        const item = pending.item;
        const pendingDraftIdV730 = String(
          pending.serverRegistrationDraftIdV730
          || (typeof getRegistrationDraft === 'function' && getRegistrationDraft() && getRegistrationDraft().serverRegistrationDraftIdV730)
          || ''
        ).trim();
        // v23.7.350: 테스트 등록완료에서는 기존 전체 보관함/구버전 사진 캐시를 병합하지 않습니다.
        // getItems()가 과거 base64 포함 저장값을 모두 읽으면서 등록완료 버튼이 오래 멈추는 문제가 있어,
        // 현재 STORAGE_KEY 목록 + 이번 등록 1건만 빠르게 처리합니다.
        const items = window.SITEPASS_TEST_NO_PAYMENT_MODE
          ? getImmediateRegistrationCompletionItems(item)
          : getItems();
        const existingIndex = items.findIndex(x => String(x.code || '') === String(item.code || ''));
        const info = window.SITEPASS_TEST_NO_PAYMENT_MODE
          ? { key:'test-free', label:'테스트 무료등록', price:'결제없음', days:60, serviceStatus:'실사용베타', planText:'테스트 무료등록 · 결제없음', additional: pending.paymentTier === 'additional' }
          : getPlanInfo(plan || getSelectedPaymentPlan(), { additional: pending.paymentTier === 'additional' });
        const now = new Date();
        const nowIso = now.toISOString();
        const equipmentRegister = getEquipmentRegisterModule();
        let paidItem = equipmentRegister.buildPaidRegistrationItem
          ? equipmentRegister.buildPaidRegistrationItem({
              item,
              info,
              nowIso,
              trialEndsAt:addDaysIso(nowIso, info.days),
              managerExpireAt:new Date(getSevenDaysFromNowMs()).toISOString(),
              managerShareToken:makeManagerShareToken(),
              paymentTier:pending.paymentTier
            })
          : {
              ...item,
              serviceStatus: info.serviceStatus,
              paymentPlan: info.key,
              basicPlan: info.planText,
              paidAt: nowIso,
              trialEndsAt: addDaysIso(nowIso, info.days),
              managerExpireAt: new Date(getSevenDaysFromNowMs()).toISOString(),
              managerShareToken: makeManagerShareToken(),
              paymentStatus: '등록결제완료',
              paymentAmount: info.price,
              paymentMethod: '등록 결제 테스트 처리',
              paymentTier: pending.paymentTier,
              updatedAt: nowIso
            };
        if (!equipmentRegister.buildPaidRegistrationItem && paidItem.bundleMeta) paidItem.bundleMeta.paymentText = info.planText + ' 결제완료';
        if (window.SITEPASS_TEST_NO_PAYMENT_MODE) paidItem = markSitePassEquipmentUnsyncedV476(applyCurrentMemberOwnerForEquipmentSync(paidItem, true), 'test_registration_pending');

        if (existingIndex >= 0) items[existingIndex] = paidItem;
        else items.unshift(paidItem);

        if (window.SITEPASS_TEST_NO_PAYMENT_MODE) {
          // v23.7.350: 테스트 등록 완료는 현장 사용감이 중요합니다.
          // Supabase 저장/RPC 응답을 기다리면 등록 완료 버튼에서 오래 멈추므로,
          // QR/보관함 목록정보를 먼저 가볍게 저장하고 보관함으로 즉시 이동합니다.
          clearPendingRegistration();
          const saveResult = setItemsForImmediateRegistrationCompletion(items);
          if (!saveResult.ok) {
            alert('브라우저 저장공간이 부족해서 보관함 목록 저장에 실패했습니다. 기존 임시자료를 정리한 뒤 다시 등록해주세요.');
            return;
          }
          clearRegistrationDraft();
          updateHomeRegistrationButton();
          resetForm(false);
          // v23.7.350: showScreen('listScreen') 내부의 registerScreen 이탈 자동저장을 건너뜁니다.
          // 등록완료 직후에는 이미 clearRegistrationDraft()를 했으므로 다시 저장하면 대기시간만 길어집니다.
          window.sitePassFastCompletingRegistration = true;
          window.sitePassFastCompletionItem = makeStorageTinyItem(paidItem);
          try { showScreen('listScreen', { replace:true }); } catch (e) { console.warn('보관함 화면 이동 실패:', e); }
          finally { setTimeout(function(){ window.sitePassFastCompletingRegistration = false; }, 1200); }
          // v23.7.350: 등록완료 직후 renderList()를 즉시 다시 돌리지 않습니다.
          // 전체 보관함 병합/렌더링은 무거울 수 있으므로 사용자가 보관함에 먼저 도착하게 합니다.
          const paymentSavedLightNote = getStorageFallbackNote(saveResult);
          sitePassEquipmentSyncMessage = '테스트 등록완료: 보관함 먼저 저장, 서버 동기화는 뒤에서 처리 중';
          setTimeout(function(){
            try {
              alert(`테스트 등록이 완료되었습니다.\n\n${escapePlainTextForAlert(paidItem.equipmentName || '장비')} QR링크가 생성되고 보관함에 저장되었습니다.${paymentSavedLightNote}\n\n※ 서버 동기화는 뒤에서 처리합니다. 테스트 기간에는 결제단계를 건너뜁니다.`);
            } catch (e) {}
          }, 80);
          setTimeout(async function(){
            try {
              const bgResult = await saveEquipmentItemToSupabase(paidItem, 'test_free_completed_background');
              sitePassEquipmentSyncMessage = bgResult && bgResult.ok ? '장비 서버저장 완료: 백그라운드 동기화' : ('장비 서버저장 확인 필요: ' + (bgResult?.error?.message || bgResult?.error || '알 수 없음'));
              if (bgResult && bgResult.ok && pendingDraftIdV730) {
                const lifecycleV730 = window.SitePassRegistrationDraftLifecycleV730;
                if (lifecycleV730 && typeof lifecycleV730.finish === 'function') {
                  await lifecycleV730.finish(pendingDraftIdV730, 'completed');
                }
              }
            } catch (e) {
              console.warn('테스트 등록완료 후 백그라운드 서버 저장 실패:', e);
              sitePassEquipmentSyncMessage = '장비 서버저장 확인 필요: ' + (e?.message || e);
            }
          }, 250);
          return;
        }

        // 정식 결제 모드에서는 기존처럼 저장/서버확인을 함께 처리합니다.
        let paidServerResult = null;
        try { paidServerResult = await saveEquipmentItemToSupabase(paidItem, 'payment_completed'); } catch (e) { console.warn('결제완료 장비 서버 저장 실패:', e); paidServerResult = { ok:false, error:e }; }
        const saveResult = setItemsWithFallback(items);
        if (!saveResult.ok && !(paidServerResult && paidServerResult.ok)) {
          alert('결제는 확인되었지만 브라우저 저장공간과 서버 저장이 모두 실패했습니다. 기존 코드를 삭제하거나 사진 용량을 줄인 뒤 다시 시도해주세요.');
          return;
        }
        try { await syncSupabaseEquipmentItems(true); } catch (e) {}
        if (paidServerResult && paidServerResult.ok && pendingDraftIdV730) {
          try {
            const lifecycleV730 = window.SitePassRegistrationDraftLifecycleV730;
            if (lifecycleV730 && typeof lifecycleV730.finish === 'function') {
              await lifecycleV730.finish(pendingDraftIdV730, 'completed');
            }
          } catch (e) {
            console.warn('등록완료 draft 추적 종료 지연:', e);
          }
        }
        clearPendingRegistration();
        clearRegistrationDraft();
        updateHomeRegistrationButton();
        resetForm(false);
        const paymentSavedLightNote = getStorageFallbackNote(saveResult);
        const paidServerText = paidServerResult && paidServerResult.ok ? '\n\n장비 서버저장: 완료' : '\n\n장비 서버저장: 확인 필요 - ' + escapePlainTextForAlert(sitePassEquipmentSyncMessage || (paidServerResult?.error?.message || paidServerResult?.error || '알 수 없음'));
        alert(`${info.label} 결제가 완료되었습니다.\n\n${escapePlainTextForAlert(paidItem.equipmentName || '장비')} QR링크가 생성되고 보관함에 저장되었습니다.${paymentSavedLightNote}${paidServerText}`);
        renderDetail(paidItem.code);
      } finally {
        sitePassRegistrationCompletionBusy = false;
      }
    }

    function escapePlainTextForAlert(text) {
      return String(text || '').split(String.fromCharCode(13)).join(' ').split(String.fromCharCode(10)).join(' ').trim();
    }

// ---- merged from app-register-share-payment-06.js ----
// SitePass v23.7.350 - app-register-share-payment finer split (06/15)
function resetForm(clearEdit = true) {
      if (clearEdit) editingCode = '';
      const no = document.getElementById('equipmentNo');
      const name = document.getElementById('equipmentName');
      if (no) { no.value = ''; no.readOnly = false; }
      if (name) name.value = '';
      const includeDriver = document.getElementById('includeDriverDocs');
      const includeWorker = document.getElementById('includeWorkerDocs');
      if (includeDriver) includeDriver.checked = false;
      if (includeWorker) includeWorker.checked = false;
      renderDocCards();
      renderAlertPreview();
      renderBundleSummary();
      updateRegisterModeUi();
    }

    function readLocalJsonArray(key) {
      if (!key) return [];
      try {
        const parsed = JSON.parse(localStorage.getItem(key) || '[]');
        return Array.isArray(parsed) ? parsed : [];
      } catch (e) {
        return [];
      }
    }

    const SITEPASS_MEMBER_EQUIPMENT_CACHE_PREFIX_V520 = SERVER_EQUIPMENT_CACHE_KEY + '_member_';

    function getSitePassMemberEquipmentCacheKeyV520() {
      try {
        const strong = typeof getCurrentSitePassMemberStrongStorageScopeKeys === 'function'
          ? getCurrentSitePassMemberStrongStorageScopeKeys()
          : [];
        const member = typeof getCurrentSitePassMemberForEquipmentSync === 'function'
          ? getCurrentSitePassMemberForEquipmentSync()
          : null;
        const fallback = member && (member.id || member.authUserId || member.signupId || member.loginId || member.providerId || member.email || member.phone);
        const identity = normalizeSitePassMemberStorageScopeKey((strong && strong[0]) || fallback || 'anonymous');
        return SITEPASS_MEMBER_EQUIPMENT_CACHE_PREFIX_V520 + (identity || 'anonymous');
      } catch (e) {
        return SITEPASS_MEMBER_EQUIPMENT_CACHE_PREFIX_V520 + 'anonymous';
      }
    }

    function getServerEquipmentCache() {
      try {
        if (isSitePassMemberServerAuthoritativeMode()) {
          const memberKey = getSitePassMemberEquipmentCacheKeyV520();
          const memberRows = readLocalJsonArray(memberKey);
          if (memberRows.length) return filterCurrentMemberEquipmentStorageScope(memberRows);
          const legacyRows = filterCurrentMemberEquipmentStorageScope(readLocalJsonArray(SERVER_EQUIPMENT_CACHE_KEY));
          if (legacyRows.length) {
            try { localStorage.setItem(memberKey, JSON.stringify(legacyRows)); } catch (e) {}
            return legacyRows;
          }
          return [];
        }
      } catch (e) {}
      return readLocalJsonArray(SERVER_EQUIPMENT_CACHE_KEY);
    }

    // v23.7.350: 일반회원 보관함은 서버 100% 기준입니다.
    // PC localStorage에 남은 예전 장비자료는 최종 보관함 기준으로 쓰지 않고,
    // 로그인 유지/작성중 임시저장/등록 직후 임시표시만 허용합니다.
    let sitePassServerAuthoritativeEquipmentItems = [];

    function isSitePassMemberServerAuthoritativeMode() {
      try {
        return !!(typeof isMemberLoggedIn === 'function' && isMemberLoggedIn() && !(typeof isAdminLoggedIn === 'function' && isAdminLoggedIn()));
      } catch (e) {
        return false;
      }
    }

    function setSitePassServerAuthoritativeEquipmentItems(list) {
      let safe = (Array.isArray(list) ? list : []).filter(Boolean).filter(function(item) { return !sitePassEquipmentStatusLooksDeleted(item); });
      safe = filterCurrentMemberEquipmentStorageScope(safe);
      sitePassServerAuthoritativeEquipmentItems = mergeEquipmentItemLists(safe);
      try { window.sitePassServerAuthoritativeEquipmentItems = sitePassServerAuthoritativeEquipmentItems.slice(); } catch (e) {}
      return sitePassServerAuthoritativeEquipmentItems;
    }

    function getSitePassServerAuthoritativeEquipmentItems() {
      const runtime = Array.isArray(sitePassServerAuthoritativeEquipmentItems) ? sitePassServerAuthoritativeEquipmentItems : [];
      if (runtime.length) return runtime.slice();
      if (Number(sitePassMemberEquipmentSyncedAt || 0) > 0) return [];

      // v23.7.495: 직전 서버 조회 결과를 먼저 보여주고 최신 서버 동기화는 뒤에서 진행합니다.
      // 기존에는 캐시를 저장해 놓고도 일반회원 보관함에서 항상 빈 배열을 반환해,
      // 휴대폰이 Supabase 응답(약 25초)을 받을 때까지 목록이 나타나지 않았습니다.
      try {
        const cached = filterCurrentMemberEquipmentStorageScope(getServerEquipmentCache())
          .filter(function(item){ return item && !sitePassEquipmentStatusLooksDeleted(item); });
        if (cached.length) {
          sitePassServerAuthoritativeEquipmentItems = mergeEquipmentItemLists(cached);
          try { window.sitePassServerAuthoritativeEquipmentItems = sitePassServerAuthoritativeEquipmentItems.slice(); } catch (e) {}
          try { window.sitePassMemberEquipmentCacheVisibleV495 = true; } catch (e) {}
          return sitePassServerAuthoritativeEquipmentItems.slice();
        }
      } catch (e) {
        try { console.info('보관함 빠른 캐시 표시 생략:', e && e.message ? e.message : e); } catch (ignore) {}
      }
      return [];
    }

    function primeSitePassMemberEquipmentCacheV520() {
      try {
        if (!isSitePassMemberServerAuthoritativeMode()) return [];
        const cached = filterCurrentMemberEquipmentStorageScope(getServerEquipmentCache())
          .filter(function(item){ return item && !sitePassEquipmentStatusLooksDeleted(item); });
        if (!cached.length) return [];
        const visible = mergeEquipmentItemLists(cached, getSitePassUnsyncedEquipmentItemsV476 ? getSitePassUnsyncedEquipmentItemsV476() : []);
        setSitePassServerAuthoritativeEquipmentItems(visible);
        try { runtimeEquipmentItems = mergeEquipmentItemLists(visible); } catch (e) {}
        return visible;
      } catch (e) {
        return [];
      }
    }
    try { window.sitePassPrimeMemberEquipmentCacheV520 = primeSitePassMemberEquipmentCacheV520; } catch (e) {}

    function removeSitePassServerAuthoritativeEquipmentByCode(code) {
      const target = String(code || '').trim();
      if (!target) return;
      sitePassServerAuthoritativeEquipmentItems = (Array.isArray(sitePassServerAuthoritativeEquipmentItems) ? sitePassServerAuthoritativeEquipmentItems : []).filter(function(item) {
        return String(item && item.code || '').trim() !== target;
      });
      try { window.sitePassServerAuthoritativeEquipmentItems = sitePassServerAuthoritativeEquipmentItems.slice(); } catch (e) {}
    }

    try { window.sitePassRemoveServerAuthoritativeEquipmentByCode = removeSitePassServerAuthoritativeEquipmentByCode; } catch (e) {}
    try { window.sitePassClearServerAuthoritativeEquipmentItems = function() { setSitePassServerAuthoritativeEquipmentItems([]); try { runtimeEquipmentItems = []; } catch (e) {} }; } catch (e) {}


    function sitePassEquipmentStatusLooksDeleted(item) {
      item = item && typeof item === 'object' ? item : {};
      if (item.isDeleted || item.is_deleted || item.deleted || item.deletedAt || item.deleted_at || item.withdrawnAt || item.withdrawn_at) return true;
      const raw = [
        item.serviceStatus, item.service_status,
        item.paymentStatus, item.payment_status,
        item.saveReason, item.save_reason,
        item.status, item.deletedReason, item.deleted_reason,
        item.itemStatus, item.item_status
      ].map(function(v){ return String(v || '').toLowerCase(); }).join(' ');
      if (!raw) return false;
      return raw.indexOf('archive_delete') >= 0 || raw.indexOf('withdrawn') >= 0 || raw.indexOf('force_withdrawn') >= 0 || raw.indexOf('deleted') >= 0 || raw.indexOf('orphan_deleted') >= 0 || raw.indexOf('탈퇴') >= 0 || raw.indexOf('삭제') >= 0 || raw.indexOf('정리') >= 0 || raw.indexOf('차단') >= 0;
    }

    function makeCompactServerEquipmentCacheItem(item) {
      // v23.7.541: localStorage 용량이 부족해도 장비명만 남기고 docs를 버리지 않습니다.
      // data/blob/signed URL은 저장하지 않고, 서류 메타정보와 Storage 경로만 보존해
      // 로그인 직후 상세보기·링크화면이 서버 전체 동기화를 기다리지 않게 합니다.
      if (!item || typeof item !== 'object') return item;
      const compact = {};
      [
        'id','code','type','kind','category','equipmentNo','equipmentName','name','title',
        'ownerName','ownerPhone','ownerMemberId','ownerSignupId','ownerProviderId',
        'memberId','memberName','memberPhone','createdAt','updatedAt',
        'expiresAt','expireDate','shareExpiresAt','managerExpireAt','managerShareExpiresAt',
        'status','serviceStatus','paymentStatus','basicPlan','alertPlan','forwardPolicy',
        'storageMode','storageUploadedAt','storageUploadCount','storageVerifiedCount','storageExpectedCount',
        'isDeleted','deletedAt'
      ].forEach(function(key) {
        if (item[key] !== undefined && item[key] !== null && item[key] !== '') compact[key] = item[key];
      });

      if (item.bundleMeta && typeof item.bundleMeta === 'object') {
        compact.bundleMeta = {};
        ['paymentText','unit','equipmentDocCount','driverDocCount','workerDocCount','totalDocCount'].forEach(function(key){
          if (item.bundleMeta[key] !== undefined && item.bundleMeta[key] !== null && item.bundleMeta[key] !== '') compact.bundleMeta[key] = item.bundleMeta[key];
        });
        if (Array.isArray(item.bundleMeta.includedGroups)) compact.bundleMeta.includedGroups = item.bundleMeta.includedGroups.slice(0, 3);
      }

      function compactStoredPage(page) {
        page = page && typeof page === 'object' ? page : {};
        const out = {};
        [
          'id','fileName','fileType','mimeType','type','pageIndex','width','height','size','uploadedAt',
          'storageBucket','storage_bucket','storagePath','storage_path','filePath','file_path',
          'objectPath','object_path','path','storageMode'
        ].forEach(function(key){
          if (page[key] !== undefined && page[key] !== null && page[key] !== '') out[key] = page[key];
        });
        return out;
      }

      function compactStoredDoc(doc, fallbackKey) {
        doc = doc && typeof doc === 'object' ? doc : {};
        const out = {};
        [
          'id','key','docKey','docKind','type','name','title','label','groupKey','groupTitle',
          'required','expiry','expireDate','expiresAt','educationDate','status','uploadedAt','updatedAt',
          'fileName','fileType','mimeType','pageCount','storageBucket','storage_bucket',
          'storagePath','storage_path','filePath','file_path','objectPath','object_path','path','storageMode'
        ].forEach(function(key){
          if (doc[key] !== undefined && doc[key] !== null && doc[key] !== '') out[key] = doc[key];
        });
        if (!out.key && fallbackKey) out.key = fallbackKey;
        out.pages = (Array.isArray(doc.pages) ? doc.pages : []).map(compactStoredPage).filter(function(page){
          return Object.keys(page).length > 0;
        }).slice(0, 20);
        if (!out.pageCount && out.pages.length) out.pageCount = out.pages.length;
        if (!out.fileName && out.pages.length) out.fileName = out.pages[0].fileName || ('첨부 ' + out.pages.length + '장');
        return out;
      }

      if (item.docs && typeof item.docs === 'object') {
        compact.docs = {};
        Object.keys(item.docs).forEach(function(key){
          const doc = compactStoredDoc(item.docs[key], key);
          if (Object.keys(doc).length > 1 || (doc.pages && doc.pages.length)) compact.docs[key] = doc;
        });
      }
      if (Array.isArray(item.documents)) {
        compact.documents = item.documents.map(function(doc, index){ return compactStoredDoc(doc, String(doc && (doc.key || doc.type) || ('document' + (index + 1)))); }).slice(0, 20);
      }
      compact.sitePassCompactDocsCacheV541 = true;
      return compact;
    }

    function setServerEquipmentCache(list) {
      let safeList = Array.isArray(list) ? list : [];
      try {
        if (window.SitePassArchive && typeof window.SitePassArchive.filterArchiveVisibleItems === 'function') {
          safeList = window.SitePassArchive.filterArchiveVisibleItems(safeList);
        }
      } catch (e) {}
      try {
        if (isSitePassMemberServerAuthoritativeMode()) safeList = filterCurrentMemberEquipmentStorageScope(safeList);
      } catch (e) {}

      const keys = [SERVER_EQUIPMENT_CACHE_KEY];
      try {
        if (isSitePassMemberServerAuthoritativeMode()) keys.unshift(getSitePassMemberEquipmentCacheKeyV520());
      } catch (e) {}
      const uniqueKeys = Array.from(new Set(keys.filter(Boolean)));

      let wrote = false;
      uniqueKeys.forEach(function(key) {
        try {
          localStorage.setItem(key, JSON.stringify(safeList));
          wrote = true;
        } catch (e) {
          try {
            const compactList = safeList.map(makeCompactServerEquipmentCacheItem).slice(0, 300);
            localStorage.setItem(key, JSON.stringify(compactList));
            wrote = true;
          } catch (compactError) {
            console.info('서버 장비 캐시는 용량 제한으로 이번 회차 저장을 생략했습니다. 서버 데이터 원본은 유지됩니다.');
          }
        }
      });
      return wrote;
    }

    function mergeEquipmentItemLists() {
      const map = new Map();
      Array.from(arguments).forEach(list => {
        (Array.isArray(list) ? list : []).forEach(item => {
          if (!item || sitePassEquipmentStatusLooksDeleted(item)) return;
          const code = String(item.code || '').trim() || ('NO-CODE-' + Math.random());
          try {
            if (window.SitePassArchive && typeof window.SitePassArchive.isArchiveDeletedCode === 'function' && window.SitePassArchive.isArchiveDeletedCode(code)) return;
          } catch (e) {}
          const existing = map.get(code) || {};
          map.set(code, { ...existing, ...item });
        });
      });
      return Array.from(map.values()).sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
    }

    function normalizeSupabaseEquipmentRow(row) {
      if (!row) return null;
      if (sitePassEquipmentStatusLooksDeleted(row)) return null;
      let item = row.item_json || row.payload || row.data || null;
      if (typeof item === 'string') {
        try { item = JSON.parse(item); } catch (e) { item = null; }
      }
      if (!item || typeof item !== 'object') item = {};
      item.code = item.code || row.code || '';
      item.equipmentId = item.equipmentId || item.equipment_id || row.equipment_id || '';
      item.equipment_id = item.equipment_id || item.equipmentId || row.equipment_id || '';
      item.equipmentNo = item.equipmentNo || row.equipment_no || '';
      item.equipmentName = item.equipmentName || row.equipment_name || '';
      item.ownerMemberId = item.ownerMemberId || row.owner_member_id || '';
      item.ownerAuthUid = item.ownerAuthUid || item.owner_auth_uid || row.owner_auth_uid || row.owner_auth_user_id || '';
      item.owner_auth_uid = item.owner_auth_uid || item.ownerAuthUid || row.owner_auth_uid || row.owner_auth_user_id || '';
      item.ownerAuthUserId = item.ownerAuthUserId || item.owner_auth_user_id || item.ownerAuthUid || '';
      item.ownerSignupId = item.ownerSignupId || row.owner_signup_id || '';
      item.ownerProviderId = item.ownerProviderId || row.owner_provider_id || '';
      item.ownerName = item.ownerName || row.owner_name || '';
      item.ownerPhone = item.ownerPhone || row.owner_phone || '';
      item.serviceStatus = item.serviceStatus || row.service_status || '';
      item.paymentStatus = item.paymentStatus || row.payment_status || '';
      item.saveReason = item.saveReason || row.save_reason || '';

      // OFFICIAL STEP103 v792:
      // active-list 판정은 item_json/client 값보다 DB lifecycle_status를 우선합니다.
      const serverLifecycleStatusV792 = String(row.lifecycle_status || '').trim().toLowerCase();
      if (serverLifecycleStatusV792) {
        item.lifecycleStatus = serverLifecycleStatusV792;
        item.lifecycle_status = serverLifecycleStatusV792;
      }

      if (sitePassEquipmentStatusLooksDeleted(item)) return null;
      item.createdAt = item.createdAt || row.created_at || '';
      item.updatedAt = item.updatedAt || row.updated_at || '';
      item.fromSupabaseEquipment = true;
      sanitizeGhostEquipmentDocsV581(item);
      return item.code ? item : null;
    }

    // OFFICIAL STEP103 v792:
    // draft 장비는 등록검증/active 전환 전까지 일반 보관함에 표시하지 않습니다.
    function sitePassStep103IsDraftEquipmentV792(item) {
      item = item && typeof item === 'object' ? item : {};
      const lifecycle = String(
        item.lifecycleStatus ||
        item.lifecycle_status ||
        ''
      ).trim().toLowerCase();

      return lifecycle === 'draft';
    }

    function sitePassStep103FilterDraftFromActiveListV792(list) {
      return (Array.isArray(list) ? list : []).filter(function(item) {
        return !!item && !sitePassStep103IsDraftEquipmentV792(item);
      });
    }

    function mergePendingRegistrationIntoItems(list) {
      // 일반회원 서버원본 보관함에서는 작성 중 registration draft를
      // active 목록에 임의 병합하지 않습니다.
      if (isSitePassMemberServerAuthoritativeMode()) {
        return sitePassStep103FilterDraftFromActiveListV792(
          mergeEquipmentItemLists(list)
        );
      }

      const pendingList = [];
      try {
        const pending = getPendingRegistration();
        const pendingItem = pending && pending.item ? pending.item : null;
        if (pendingItem && pendingItem.code && !isLikelyBrokenNoPhotoRegistrationItem(pendingItem)) pendingList.push(pendingItem);
      } catch (e) {}
      const cacheForMode = isSitePassMemberServerAuthoritativeMode() ? [] : getServerEquipmentCache();
      return mergeEquipmentItemLists(cacheForMode, list, pendingList);
    }



    // v23.7.350: 실패/미완성 등록건 방지용 첨부 데이터 검사
    // v321~v322 빠른 등록 중 사진 데이터가 없는 항목이 QR만 생성되어 뒤늦게 보관함에 뜨는 문제를 막습니다.
    function isUsableAttachmentData(value) {
      const text = String(value || '');
      if (!text) return false;
      return text.indexOf('data:image/') === 0 || text.indexOf('data:application/pdf') === 0 || text.indexOf('blob:') === 0 || text.indexOf('https://') === 0 || text.indexOf('http://') === 0;
    }

    function docHasDownloadableData(doc) {
      doc = (doc && typeof doc === 'object') ? doc : {};
      if (isUsableAttachmentData(doc.previewDataUrl) || isUsableAttachmentData(doc.editDataUrl) || isUsableAttachmentData(doc.originalDataUrl) || isUsableAttachmentData(doc.correctedDataUrl) || isUsableAttachmentData(doc.fileUrl) || isUsableAttachmentData(doc.downloadUrl)) return true;
      const pages = Array.isArray(doc.pages) ? doc.pages : [];
      return pages.some(function(page) {
        page = (page && typeof page === 'object') ? page : {};
        return isUsableAttachmentData(page.previewDataUrl) || isUsableAttachmentData(page.editDataUrl) || isUsableAttachmentData(page.originalDataUrl) || isUsableAttachmentData(page.correctedDataUrl) || isUsableAttachmentData(page.fileUrl) || isUsableAttachmentData(page.downloadUrl);
      });
    }

    function sitePassDocPlaceholderFileNameV581(value) {
      const text = String(value || '').trim();
      if (!text) return true;
      return (
        /^첨부됨$/i.test(text) ||
        /^첨부\s*없음$/i.test(text) ||
        /^첨부\s*\d+장$/i.test(text) ||
        /^첨부\s*\d+장\s*[·-]\s*첨부됨$/i.test(text) ||
        /^첨부파일$/i.test(text)
      );
    }

    function sitePassObjectHasRealAttachmentValueV581(obj) {
      obj = (obj && typeof obj === 'object') ? obj : {};
      const path = String(
        obj.storagePath || obj.storage_path ||
        obj.objectPath || obj.object_path ||
        obj.filePath || obj.file_path || ''
      ).replace(/^\/+/, '').trim();
      if (path) return true;

      const media = [
        obj.previewDataUrl, obj.editDataUrl, obj.originalDataUrl,
        obj.correctedDataUrl, obj.fileDataUrl, obj.dataUrl,
        obj.fileObjectUrl, obj.blobUrl, obj.fileUrl, obj.downloadUrl,
        obj.signedUrl, obj.storageAccessUrl, obj.storagePublicUrl,
        obj.publicUrl
      ];
      return media.some(function(value) {
        return !!String(value || '').trim();
      });
    }

    function docLooksAttached(doc) {
      doc = (doc && typeof doc === 'object') ? doc : {};
      if (sitePassObjectHasRealAttachmentValueV581(doc)) return true;
      const pages = Array.isArray(doc.pages) ? doc.pages : [];
      if (pages.some(sitePassObjectHasRealAttachmentValueV581)) return true;
      const fileName = String(doc.fileName || '').trim();
      return !!fileName && !sitePassDocPlaceholderFileNameV581(fileName);
    }

    function sanitizeGhostEquipmentDocsV581(item) {
      if (!item || typeof item !== 'object' || !item.docs || typeof item.docs !== 'object') return item;
      Object.keys(item.docs).forEach(function(key) {
        const doc = item.docs[key];
        if (!doc || typeof doc !== 'object' || String(doc.groupKey || 'equipment') !== 'equipment') return;
        if (docLooksAttached(doc)) return;
        doc.pages = [];
        doc.pageCount = 0;
        doc.fileName = '';
        [
          'storageBucket','storagePath','storage_bucket','storage_path',
          'previewDataUrl','editDataUrl','originalDataUrl','correctedDataUrl',
          'fileDataUrl','dataUrl','fileObjectUrl','blobUrl','fileUrl',
          'downloadUrl','signedUrl','storageAccessUrl','storagePublicUrl',
          'publicUrl'
        ].forEach(function(field){ if (field in doc) doc[field] = ''; });
      });
      return item;
    }

    function getAttachedDocs(item) {
      const docs = item && item.docs && typeof item.docs === 'object' ? item.docs : {};
      return Object.values(docs).filter(docLooksAttached);
    }

    function getAttachedDocsWithoutDownloadData(item) {
      return getAttachedDocs(item).filter(function(doc) { return !docHasDownloadableData(doc); });
    }

    function itemHasDownloadableDocData(item) {
      return getAttachedDocs(item).some(docHasDownloadableData);
    }

    function isLikelyBrokenNoPhotoRegistrationItem(item) {
      if (!item || !item.code) return false;
      const attached = getAttachedDocs(item);
      const hasAnyData = attached.some(docHasDownloadableData);
      const meta = item.bundleMeta && typeof item.bundleMeta === 'object' ? item.bundleMeta : {};
      const expectedCount = Number(meta.equipmentDocCount || 0) + Number(meta.driverDocCount || 0) + Number(meta.workerDocCount || 0);
      const completedLike = String(item.serviceStatus || '') || String(item.paymentStatus || '') || String(item.basicPlan || '');
      if (attached.length > 0 && !hasAnyData) return true;
      if (!attached.length && expectedCount > 0 && completedLike) return true;
      return false;
    }

    function filterBrokenNoPhotoRegistrationItems(list) {
      // v23.7.350: 기존 보관함 항목을 자동으로 숨기지 않습니다.
      // v323의 빈 QR 방지는 신규 등록 직전 validateRegistrationItemHasDownloadableDocs()에서 처리하고,
      // 이미 저장된 항목은 사용자가 직접 확인/삭제할 수 있도록 보존합니다.
      return (Array.isArray(list) ? list : []).filter(function(item) {
        if (!item) return false;
        return !(item.sitePassEmptyQrBlocked || item.emptyQrBlocked || item.localBrokenNoPhotoRegistrationItem);
      });
    }

    function validateRegistrationItemHasDownloadableDocs(item) {
      const attached = getAttachedDocs(item);
      if (!attached.length) {
        return { ok:false, message:'첨부된 서류 사진 데이터가 없습니다. 오류로 만들어진 빈 QR이 올라가지 않도록 등록을 중단합니다. 서류를 다시 첨부한 뒤 등록완료를 눌러주세요.' };
      }
      const missingData = getAttachedDocsWithoutDownloadData(item);
      if (missingData.length) {
        const names = missingData.slice(0, 8).map(function(doc){ return (doc.groupTitle ? doc.groupTitle + ' - ' : '') + (doc.title || doc.fileName || '서류'); });
        return { ok:false, message:'첨부표시는 있지만 QR/다운로드용 사진 데이터가 없는 서류가 있습니다.\n\n' + names.join('\n') + '\n\n빈 QR이 생성되지 않도록 등록을 중단합니다. 위 서류를 다시 첨부한 뒤 등록완료를 눌러주세요.' };
      }
      if (!itemHasDownloadableDocData(item)) {
        return { ok:false, message:'QR/담당자 화면에 보여줄 서류 사진 데이터가 없습니다. 서류를 다시 첨부해주세요.' };
      }
      return { ok:true };
    }

    window.sitePassValidateRegistrationItemForSave = validateRegistrationItemHasDownloadableDocs;
    window.sitePassItemHasDownloadableDocData = itemHasDownloadableDocData;

    function getItems() {
      try {
        if (isSitePassMemberServerAuthoritativeMode()) {
          // v23.7.350: 일반회원 보관함은 서버목록만 최종 기준으로 사용합니다.
          // PC에 남은 구버전 localStorage 장비를 섞으면 삭제/휴대폰/다른PC 동기화가 계속 꼬입니다.
          return (window.sitePassNormalizeItemsDocDatesV486 || function(x){ return x; })(filterBrokenNoPhotoRegistrationItems(filterCurrentMemberEquipmentStorageScope(mergePendingRegistrationIntoItems(mergeEquipmentItemLists(getSitePassServerAuthoritativeEquipmentItems(), getSitePassUnsyncedEquipmentItemsV476())))));
        }
        const localLists = [
          readLocalJsonArray(PREV_STORAGE_KEY),
          readLocalJsonArray(PREV_STORAGE_KEY_2),
          readLocalJsonArray(PREV_STORAGE_KEY_3),
          readLocalJsonArray(PREV_STORAGE_KEY_4),
          readLocalJsonArray(PREV_STORAGE_KEY_5),
          readLocalJsonArray(PREV_STORAGE_KEY_6),
          readLocalJsonArray(PREV_STORAGE_KEY_7),
          readLocalJsonArray(STORAGE_KEY)
        ];
        return (window.sitePassNormalizeItemsDocDatesV486 || function(x){ return x; })(filterBrokenNoPhotoRegistrationItems(mergePendingRegistrationIntoItems(mergeEquipmentItemLists.apply(null, localLists.concat([runtimeEquipmentItems])))));
      }
      catch (error) {
        if (isSitePassMemberServerAuthoritativeMode()) return (window.sitePassNormalizeItemsDocDatesV486 || function(x){ return x; })(filterBrokenNoPhotoRegistrationItems(filterCurrentMemberEquipmentStorageScope(mergePendingRegistrationIntoItems(mergeEquipmentItemLists(getSitePassServerAuthoritativeEquipmentItems(), getSitePassUnsyncedEquipmentItemsV476())))));
        return (window.sitePassNormalizeItemsDocDatesV486 || function(x){ return x; })(filterBrokenNoPhotoRegistrationItems(mergePendingRegistrationIntoItems(runtimeEquipmentItems)));
      }
    }


    // v23.7.553-recovery-test: 회원 보관함·상세보기·링크화면이 같은 서버 장비 원본을 사용합니다.
    // 일반회원 로그인 상태에서는 localStorage 장비목록을 원본으로 다시 섞지 않고,
    // 서버 최신목록 → 서버 캐시 → 아직 서버저장 확인 중인 현재 등록건 순서로만 찾습니다.
    function sitePassEquipmentCodeMatchesV519(item, targetCode) {
      if (!item || typeof item !== 'object') return false;
      const target = String(targetCode || '').trim();
      if (!target) return false;
      const nested = [item.item_json, item.item_data, item.payload, item.data].filter(function(v){ return v && typeof v === 'object'; });
      const values = [
        item.code, item.share_code, item.shareCode, item.publicShareCode, item.managerShareCode,
        item.qrCode, item.qr_code, item.equipmentCode, item.equipment_code, item.id,
        item.originalEquipmentCode, item.original_equipment_code
      ];
      nested.forEach(function(row){
        values.push(row.code, row.share_code, row.shareCode, row.equipmentCode, row.equipment_code, row.id);
      });
      return values.some(function(value){ return String(value || '').trim() === target; });
    }

    function getSitePassCanonicalEquipmentItemV519(code) {
      const target = String(code || '').trim();
      if (!target) return null;
      const lists = [];
      if (isSitePassMemberServerAuthoritativeMode()) {
        try { lists.push(getSitePassServerAuthoritativeEquipmentItems()); } catch (e) {}
        try { lists.push(getServerEquipmentCache()); } catch (e) {}
        try { lists.push(getSitePassUnsyncedEquipmentItemsV476()); } catch (e) {}
      } else {
        try { lists.push(getItems()); } catch (e) {}
      }
      for (const list of lists) {
        const found = (Array.isArray(list) ? list : []).find(function(item){ return sitePassEquipmentCodeMatchesV519(item, target); });
        if (found) {
          if (!found.code) found.code = target;
          return found;
        }
      }
      return null;
    }

    try {
      window.sitePassGetCanonicalEquipmentItemV519 = getSitePassCanonicalEquipmentItemV519;
      window.sitePassEquipmentCodeMatchesV519 = sitePassEquipmentCodeMatchesV519;
    } catch (e) {}

    function buildSupabaseEquipmentRow(item, reason) {
      if (!item) return null;
      item = applyCurrentMemberOwnerForEquipmentSync(item, shouldSyncSupabaseMyEquipmentItemsForCurrentContext());
      if (!item || !item.code) return null;
      let light = item;
      try { light = makeStorageTinyItem(item); } catch (e) { try { light = makeStorageLightItem(item); } catch (e2) { light = { ...item }; } }
      return {
        code: String(item.code || ''),
        equipment_no: String(item.equipmentNo || ''),
        equipment_name: String(item.equipmentName || ''),
        owner_member_id: String(item.ownerMemberId || item.owner_member_id || ''),
        owner_auth_uid: String(item.ownerAuthUid || item.owner_auth_uid || item.ownerAuthUserId || item.owner_auth_user_id || ''),
        owner_signup_id: String(item.ownerSignupId || ''),
        owner_provider_id: String(item.ownerProviderId || ''),
        owner_name: String(item.ownerName || ''),
        owner_phone: String(item.ownerPhone || ''),
        service_status: String(item.serviceStatus || ''),
        payment_status: String(item.paymentStatus || ''),
        item_json: light,
        is_deleted: false,
        save_reason: String(reason || 'save'),
        updated_at: new Date().toISOString()
      };
    }

    // v23.7.477: 같은 장비코드 서버저장을 직렬화하고, statement timeout은 한 번만 재시도합니다.
    // 일반회원 anon 키에 테이블 INSERT/UPDATE 권한을 직접 열지 않고 SECURITY DEFINER RPC만 사용합니다.
    const sitePassEquipmentSaveQueueV477 = new Map();

    function waitSitePassEquipmentSaveV477(ms) {
      return new Promise(function(resolve){ setTimeout(resolve, Math.max(0, Number(ms || 0))); });
    }

    function isSitePassEquipmentRpcTimeoutV477(error) {
      const code = String(error && error.code || '');
      const message = String(error && (error.message || error.details) || '').toLowerCase();
      return code === '57014' || message.indexOf('statement timeout') >= 0 || message.indexOf('canceling statement') >= 0;
    }

    function isSitePassEquipmentRpcMissingV477(error) {
      const code = String(error && error.code || '');
      const message = String(error && (error.message || error.details) || '').toLowerCase();
      return code === 'PGRST202' || message.indexOf('could not find the function') >= 0 || message.indexOf('schema cache') >= 0;
    }

    // STEP90 v23.7.732R1C:
    // Storage에 파일을 올리기 전에 현재 로그인 회원의 장비 저장권한을 서버에서 먼저 고정합니다.
    // 신규 장비는 서버 소유 draft만 만들고, 기존 장비는 현재 회원 소유인지 확인합니다.
    async function prepareEquipmentItemSaveToSupabaseV732R1C(item) {
      const supabaseApi = window.SitePassSupabaseApi;
      if (!supabaseApi || typeof supabaseApi.rpc !== 'function') {
        throw new Error('장비 저장 사전확인 실패: Supabase RPC 연결 없음');
      }

      const preparedItem = ensureEquipmentItemCodeForSync(
        item && typeof item === 'object' ? item : {}
      );
      const code = String(preparedItem.code || '').trim();
      if (!code) throw new Error('장비 저장 사전확인 실패: 장비 code 없음');

      const rpcResult = await supabaseApi.rpc(
        'sitepass_prepare_my_equipment_item_save_v1',
        {
          p_code: code,
          p_equipment_no: String(preparedItem.equipmentNo || '').trim() || null,
          p_equipment_name: String(preparedItem.equipmentName || '').trim() || null
        }
      );
      const error = rpcResult && rpcResult.error ? rpcResult.error : null;
      if (error) {
        console.warn('장비 Storage 업로드 전 서버 소유권 사전확인 실패:', error);
        throw error;
      }

      let data = rpcResult ? rpcResult.data : null;
      if (typeof data === 'string') {
        try { data = JSON.parse(data); } catch (e) {}
      }
      if (!data || data.ok !== true) {
        throw new Error('장비 저장 사전확인 결과를 확인하지 못했습니다.');
      }
      if (data.code && String(data.code) !== code) {
        throw new Error('장비 저장 사전확인 식별자가 일치하지 않습니다.');
      }

      return {
        ok: true,
        item: preparedItem,
        data: data
      };
    }

    async function saveEquipmentItemToSupabase(item, reason) {
      const supabaseApi = window.SitePassSupabaseApi;
      if (!supabaseApi || !supabaseApi.rpc) {
        sitePassEquipmentSyncMessage = '장비 서버저장 실패: Supabase RPC 연결 없음';
        return { skipped:true, error:'Supabase RPC 연결 없음' };
      }
      const row = buildSupabaseEquipmentRow(item, reason);
      if (!row) {
        sitePassEquipmentSyncMessage = '장비 서버저장 실패: 장비 row 없음';
        return { skipped:true, error:'장비 row 없음' };
      }

      const queueKey = String(row.code || 'unknown');
      const previous = sitePassEquipmentSaveQueueV477.get(queueKey) || Promise.resolve();
      let task;
      task = previous.catch(function(){}).then(async function(){
        try {
          let rpcResult = await supabaseApi.rpc('sitepass_upsert_equipment_item', { p_row: row });
          let error = rpcResult && rpcResult.error ? rpcResult.error : null;

          // DB가 잠시 바쁘거나 같은 코드 저장이 겹친 경우 한 번만 기다렸다 재시도합니다.
          if (error && isSitePassEquipmentRpcTimeoutV477(error)) {
            console.warn('Supabase 장비 RPC 저장 시간초과, 1회 재시도:', error);
            await waitSitePassEquipmentSaveV477(1400);
            rpcResult = await supabaseApi.rpc('sitepass_upsert_equipment_item', { p_row: row });
            error = rpcResult && rpcResult.error ? rpcResult.error : null;
          }

          if (error) {
            // v477: RPC 실패 뒤 anon 테이블 UPSERT를 시도하면 401/42501만 추가 발생합니다.
            // 자료는 로컬 미동기화 대기열에 유지하고, SQL 복구 후 자동 재시도합니다.
            if (isSitePassEquipmentRpcMissingV477(error)) {
              error.sitePassHint = 'Supabase v23.7.477 장비저장 RPC SQL을 실행해주세요.';
            } else if (isSitePassEquipmentRpcTimeoutV477(error)) {
              error.sitePassHint = '장비저장 RPC가 시간초과되었습니다. v23.7.477 SQL 실행 후 다시 동기화됩니다.';
            }
            console.warn('Supabase 장비 RPC 저장 실패:', error);
            sitePassEquipmentSyncMessage = '장비 서버저장 대기: ' + (error.message || JSON.stringify(error));
            return { ok:false, pending:true, error };
          }

          const normalizedRow = normalizeSupabaseEquipmentRow(row) || item;
          const cache = getServerEquipmentCache();
          const merged = mergeEquipmentItemLists(cache, getSitePassServerAuthoritativeEquipmentItems(), [normalizedRow, item]);
          setServerEquipmentCache(merged);
          if (isSitePassMemberServerAuthoritativeMode()) {
            setSitePassServerAuthoritativeEquipmentItems(merged);
            try { runtimeEquipmentItems = mergeEquipmentItemLists(getSitePassServerAuthoritativeEquipmentItems()); } catch (e) {}
          }
          sitePassEquipmentSyncMessage = '장비 서버저장 완료: ' + (row.equipment_no || row.code || '장비');
          return { ok:true, data: rpcResult && rpcResult.data };
        } catch (e) {
          console.warn('Supabase 장비 저장 예외:', e);
          sitePassEquipmentSyncMessage = '장비 서버저장 대기: ' + (e?.message || e);
          return { ok:false, pending:true, error:e };
        }
      }).finally(function(){
        if (sitePassEquipmentSaveQueueV477.get(queueKey) === task) sitePassEquipmentSaveQueueV477.delete(queueKey);
      });
      sitePassEquipmentSaveQueueV477.set(queueKey, task);
      return task;
    }

    function shouldSyncSupabaseEquipmentItemsForCurrentContext() {
      // v23.7.350: 일반회원 화면에서 전체 장비목록 RPC/SELECT를 실행하면
      // RLS/timeout(500/401/403) 오류가 일반 등록/보관함 흐름까지 오염시킵니다.
      // 전체 장비목록 조회는 관리자 화면에서만 실행하고, 일반회원은 로컬/현재 등록건 중심으로 표시합니다.
      try {
        if (typeof isAdminLoggedIn !== 'function' || !isAdminLoggedIn()) return false;
        if (typeof sitePassCurrentScreenId !== 'undefined' && sitePassCurrentScreenId && sitePassCurrentScreenId !== 'adminScreen') return false;
        return true;
      } catch (e) {
        return false;
      }
    }

    async function syncSupabaseEquipmentItems(silent) {
      const supabaseApi = window.SitePassSupabaseApi;
      if (!supabaseApi || sitePassEquipmentSyncing) return { skipped:true, error:'Supabase API 연결 없음' };
      if (!shouldSyncSupabaseEquipmentItemsForCurrentContext()) {
        sitePassEquipmentSyncMessage = '일반회원 화면에서는 전체 장비 서버목록 동기화를 생략했습니다.';
        return { skipped:true, reason:'member_scope' };
      }
      sitePassEquipmentSyncing = true;
      try {
        let data = null;
        let error = null;
        // v684: 관리자 전체 장비목록은 검증된 super_admin wrapper만 사용한다.
        // RPC 실패 시 RLS를 우회하려는 direct SELECT fallback을 실행하지 않는다.
        if (supabaseApi.rpc) {
          const rpcResult = await supabaseApi.rpc('sitepass_admin_list_equipment_items_v1', {});
          error = rpcResult && rpcResult.error ? rpcResult.error : null;
          data = rpcResult ? rpcResult.data : null;
          if (typeof data === 'string') {
            try { data = JSON.parse(data); } catch (e) {}
          }
          if (data && !Array.isArray(data) && Array.isArray(data.items)) data = data.items;
          if (error) console.warn('Supabase 관리자 장비목록 wrapper 실패:', error);
        } else {
          error = { message:'관리자 장비목록 RPC 사용 불가' };
        }
        if (error) {
          sitePassEquipmentSyncMessage = '장비 서버목록 불러오기 실패: ' + (error.message || JSON.stringify(error));
          if (!silent) alert(sitePassEquipmentSyncMessage);
          return { ok:false, error };
        }
        const rows = Array.isArray(data) ? data : [];
        const serverItems = rows.map(normalizeSupabaseEquipmentRow).filter(Boolean);
        const mergedItems = mergeEquipmentItemLists(serverItems, readLocalJsonArray(STORAGE_KEY), getItems());
        setServerEquipmentCache(serverItems);
        sitePassEquipmentSyncedAt = Date.now();
        sitePassEquipmentSyncMessage = '서버 장비목록 동기화: ' + serverItems.length + '대 / 화면합산 ' + mergedItems.length + '대';
        try { updateHomeRegistrationButton(); } catch (e) {}
        try { refreshMemberUi(); } catch (e) {}
        try {
          if (isAdminLoggedIn() && sitePassCurrentScreenId === 'adminScreen') {
            if (typeof window.sitePassRequestAdminRender487 === 'function') window.sitePassRequestAdminRender487(100);
            else renderAdmin();
          }
        } catch (e) {}
        try { if (sitePassCurrentScreenId === 'listScreen') renderList(); } catch (e) {}
        return { ok:true, count:serverItems.length, visibleCount:serverItems.length };
      } catch (e) {
        sitePassEquipmentSyncMessage = '장비 서버목록 불러오기 예외: ' + (e?.message || e);
        if (!silent) alert(sitePassEquipmentSyncMessage);
        return { ok:false, error:e };
      } finally {
        sitePassEquipmentSyncing = false;
      }
    }

    let sitePassMemberEquipmentSyncing = false;
    let sitePassMemberEquipmentSyncedAt = 0;
    let sitePassMemberEquipmentSyncWaitersV541 = [];

    function waitForSitePassMemberEquipmentSyncV541(timeoutMs) {
      if (!sitePassMemberEquipmentSyncing) return Promise.resolve({ ok:true, waited:false, alreadyIdle:true });
      return new Promise(function(resolve){
        let done = false;
        const waiter = function(result){
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(result || { ok:true, waited:true });
        };
        const timer = setTimeout(function(){
          if (done) return;
          done = true;
          const index = sitePassMemberEquipmentSyncWaitersV541.indexOf(waiter);
          if (index >= 0) sitePassMemberEquipmentSyncWaitersV541.splice(index, 1);
          resolve({ ok:false, waited:true, timeout:true, error:'보관함 서버 동기화 대기시간 초과' });
        }, Math.max(1500, Number(timeoutMs || 10000)));
        sitePassMemberEquipmentSyncWaitersV541.push(waiter);
      });
    }
    window.sitePassWaitForMemberEquipmentSyncV541 = waitForSitePassMemberEquipmentSyncV541;

    function shouldSyncSupabaseMyEquipmentItemsForCurrentContext() {
      try {
        return !!(typeof isMemberLoggedIn === 'function' && isMemberLoggedIn() && !(typeof isAdminLoggedIn === 'function' && isAdminLoggedIn()));
      } catch (e) {
        return false;
      }
    }

    function getCurrentSitePassMemberForEquipmentSync() {
      // v23.7.561: 장비 소유권/캐시 범위는 '현재 로그인 세션'을 최우선으로 사용합니다.
      // 등록 보조용 owner fallback이나 오래된 window.currentMember가 현재 Auth 계정을 덮지 못하게 합니다.
      try {
        if (typeof getCurrentMemberTest === 'function') {
          const m = getCurrentMemberTest();
          if (m && typeof m === 'object') return m;
        }
      } catch (e) {}
      try {
        if (typeof getCurrentMember === 'function') {
          const m = getCurrentMember();
          if (m && typeof m === 'object') return m;
        }
      } catch (e) {}
      try {
        if (window.currentMember && typeof window.currentMember === 'object') return window.currentMember;
      } catch (e) {}
      try {
        if (typeof getEquipmentRegistrationOwnerMember === 'function') {
          const m = getEquipmentRegistrationOwnerMember();
          if (m && typeof m === 'object') return m;
        }
      } catch (e) {}
      return null;
    }

    // v23.7.428: 일반회원 보관함은 현재 로그인 회원 소유 장비만 보여줍니다.
    // 신규가입 직후 이전 테스트/샘플/다른 회원 장비가 보관함에 섞여 보이는 것을 막습니다.
    function normalizeSitePassMemberStorageScopeKey(value) {
      return String(value || '').trim().toLowerCase().replace(/\s+/g, '').replace(/[^0-9a-z가-힣@._-]/g, '');
    }

    function getCurrentSitePassMemberStorageScopeKeys() {
      const member = getCurrentSitePassMemberForEquipmentSync();
      if (!member || typeof member !== 'object') return [];
      const keys = [
        member.id, member.memberId, member.userId,
        member.signupId, member.loginId, member.signup_id, member.login_id,
        member.providerId, member.provider_id,
        member.authUserId, member.auth_user_id, member.supabaseAuthUserId,
        member.email, member.phone, member.phoneNumber, member.name, member.fullName
      ].map(normalizeSitePassMemberStorageScopeKey).filter(Boolean);
      return Array.from(new Set(keys));
    }

    function getEquipmentOwnerStorageScopeKeys(item) {
      item = item && typeof item === 'object' ? item : {};
      const ownerValues = [
        item.ownerMemberId, item.owner_member_id, item.memberId, item.member_id,
        item.ownerSignupId, item.owner_signup_id, item.signupId, item.signup_id,
        item.ownerLoginId, item.owner_login_id, item.loginId, item.login_id,
        item.ownerProviderId, item.owner_provider_id, item.providerId, item.provider_id,
        item.ownerAuthUserId, item.owner_auth_user_id, item.authUserId, item.auth_user_id, item.userId, item.user_id,
        item.ownerPhone, item.owner_phone, item.phone,
        item.ownerName, item.owner_name, item.memberName, item.member_name, item.nameForOwner
      ];
      return Array.from(new Set(ownerValues.map(normalizeSitePassMemberStorageScopeKey).filter(Boolean)));
    }

    function getCurrentSitePassMemberStrongStorageScopeKeys() {
      const member = getCurrentSitePassMemberForEquipmentSync();
      if (!member || typeof member !== 'object') return [];
      const loginId = String(member.signupId || member.loginId || member.signup_id || member.login_id || member.supabaseLoginId || '').trim();
      return Array.from(new Set([
        member.authUserId, member.auth_user_id, member.supabaseAuthUserId, member.userId, member.user_id,
        member.id, member.memberId, member.member_id,
        member.providerId, member.provider_id,
        loginId ? ('SB-' + loginId) : '',
        loginId ? ('SITEPASS-' + loginId) : '',
        loginId ? ('SITEPASS-LOGIN-' + loginId) : ''
      ].map(normalizeSitePassMemberStorageScopeKey).filter(Boolean)));
    }

    function getEquipmentOwnerStrongStorageScopeKeys(item) {
      item = item && typeof item === 'object' ? item : {};
      return Array.from(new Set([
        item.ownerAuthUid, item.owner_auth_uid, item.ownerAuthUserId, item.owner_auth_user_id,
        item.ownerMemberId, item.owner_member_id, item.memberId, item.member_id,
        item.authUserId, item.auth_user_id, item.userId, item.user_id,
        item.ownerProviderId, item.owner_provider_id, item.providerId, item.provider_id
      ].map(normalizeSitePassMemberStorageScopeKey).filter(Boolean)));
    }

    function equipmentItemBelongsToCurrentMemberStorageScope(item) {
      try {
        if (!isSitePassMemberServerAuthoritativeMode()) return true;
      } catch (e) {
        return true;
      }
      if (!item || typeof item !== 'object') return false;
      if (sitePassEquipmentStatusLooksDeleted(item)) return false;

      const member = getCurrentSitePassMemberForEquipmentSync() || {};
      const currentLoginId = String(member.signupId || member.loginId || member.signup_id || member.login_id || member.supabaseLoginId || '').trim();
      const currentPrimary = [
        member.authUserId, member.auth_user_id, member.supabaseAuthUserId, member.userId, member.user_id,
        member.id, member.memberId, member.member_id,
        currentLoginId ? ('SB-' + currentLoginId) : ''
      ].map(normalizeSitePassMemberStorageScopeKey).filter(Boolean);
      const ownerPrimary = [item.ownerAuthUid, item.owner_auth_uid, item.ownerAuthUserId, item.owner_auth_user_id, item.ownerMemberId, item.owner_member_id, item.memberId, item.member_id, item.authUserId, item.auth_user_id, item.userId, item.user_id]
        .map(normalizeSitePassMemberStorageScopeKey).filter(Boolean);
      // v23.7.493: 로그인 직후 회원 객체에 id가 잠시 비어 있어도 서버 저장 시 사용한
      // SB-로그인아이디 형식을 현재 회원 고유키로 함께 계산하여 정상 서버자료를 누락시키지 않습니다.
      if (ownerPrimary.length) {
        if (currentPrimary.length && ownerPrimary.some(function(key) { return currentPrimary.indexOf(key) >= 0; })) return true;

        // 현재 장비행의 가입아이디와 제공자 아이디가 모두 현재 로그인 회원과 일치할 때만
        // 구버전 회원객체의 id 누락을 보조 판정합니다. 다른 회원 자료는 통과시키지 않습니다.
        const ownerSignupKeys = [item.ownerSignupId, item.owner_signup_id, item.signupId, item.signup_id]
          .map(normalizeSitePassMemberStorageScopeKey).filter(Boolean);
        const currentSignupKeys = [member.signupId, member.loginId, member.signup_id, member.login_id, member.supabaseLoginId]
          .map(normalizeSitePassMemberStorageScopeKey).filter(Boolean);
        const ownerProviderKeys = [item.ownerProviderId, item.owner_provider_id, item.providerId, item.provider_id]
          .map(normalizeSitePassMemberStorageScopeKey).filter(Boolean);
        const currentProviderKeys = [
          member.providerId, member.provider_id,
          currentLoginId ? ('SITEPASS-' + currentLoginId) : '',
          currentLoginId ? ('SITEPASS-LOGIN-' + currentLoginId) : ''
        ].map(normalizeSitePassMemberStorageScopeKey).filter(Boolean);
        const signupMatches = ownerSignupKeys.length && currentSignupKeys.length && ownerSignupKeys.some(function(key) { return currentSignupKeys.indexOf(key) >= 0; });
        const providerMatches = !ownerProviderKeys.length || (currentProviderKeys.length && ownerProviderKeys.some(function(key) { return currentProviderKeys.indexOf(key) >= 0; }));
        if (signupMatches && providerMatches) return true;
        return false;
      }

      const currentProvider = [
        member.providerId, member.provider_id,
        currentLoginId ? ('SITEPASS-' + currentLoginId) : '',
        currentLoginId ? ('SITEPASS-LOGIN-' + currentLoginId) : ''
      ].map(normalizeSitePassMemberStorageScopeKey).filter(Boolean);
      const ownerProvider = [item.ownerProviderId, item.owner_provider_id, item.providerId, item.provider_id].map(normalizeSitePassMemberStorageScopeKey).filter(Boolean);
      if (ownerProvider.length) {
        if (!currentProvider.length) return false;
        return ownerProvider.some(function(key) { return currentProvider.indexOf(key) >= 0; });
      }

      // v23.7.561: Supabase Auth 계정에서는 강한 소유자 식별자가 없는 구버전 자료를
      // 이름/전화번호만으로 현재 계정 소유라고 추정하지 않습니다. 동일 이름의 독립 계정 혼합을 막습니다.
      const currentAuthUidV561 = normalizeSitePassMemberStorageScopeKey(
        member.authUserId || member.auth_user_id || member.supabaseAuthUserId || member.userId || member.user_id || ''
      );
      if (currentAuthUidV561) return false;

      // Auth UID가 없는 아주 오래된 로컬 전용 계정에서만 로그인ID/전화번호 등 구버전 키로 보조 판정합니다.
      const currentKeys = getCurrentSitePassMemberStorageScopeKeys();
      if (!currentKeys.length) return false;
      const ownerKeys = getEquipmentOwnerStorageScopeKeys(item);
      if (!ownerKeys.length) return false;
      return ownerKeys.some(function(key) { return currentKeys.indexOf(key) >= 0; });
    }

    function filterCurrentMemberEquipmentStorageScope(list) {
      if (!Array.isArray(list)) return [];
      try {
        if (!isSitePassMemberServerAuthoritativeMode()) return list;
      } catch (e) {
        return list;
      }
      return list.filter(equipmentItemBelongsToCurrentMemberStorageScope);
    }

    try {
      window.sitePassFilterCurrentMemberEquipmentStorageScope = filterCurrentMemberEquipmentStorageScope;
      window.sitePassEquipmentItemBelongsToCurrentMemberStorageScope = equipmentItemBelongsToCurrentMemberStorageScope;
    } catch (e) {}


    // v23.7.477: 등록 직후 서버 저장이 끝나기 전에 서버목록이 빈 값으로 돌아와도
    // 새 장비를 지우지 않고 보관함/상세보기에서 유지하는 회원별 미동기화 대기열입니다.
    const SITEPASS_UNSYNCED_EQUIPMENT_PREFIX_V476 = 'sitepass_unsynced_equipment_v476_';
    const sitePassUnsyncedRetryingCodesV476 = new Set();

    function getSitePassUnsyncedEquipmentScopeKeyV476() {
      const member = getCurrentSitePassMemberForEquipmentSync();
      const strong = getCurrentSitePassMemberStrongStorageScopeKeys();
      const fallback = member && (member.signupId || member.loginId || member.email || member.phone);
      return SITEPASS_UNSYNCED_EQUIPMENT_PREFIX_V476 + normalizeSitePassMemberStorageScopeKey(strong[0] || fallback || 'anonymous');
    }

    function readSitePassUnsyncedCodesV476() {
      try {
        const parsed = JSON.parse(localStorage.getItem(getSitePassUnsyncedEquipmentScopeKeyV476()) || '[]');
        return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
      } catch (e) { return []; }
    }

    function writeSitePassUnsyncedCodesV476(rows) {
      try {
        const clean = (Array.isArray(rows) ? rows : []).filter(function(row){ return row && row.code; }).slice(0, 50);
        localStorage.setItem(getSitePassUnsyncedEquipmentScopeKeyV476(), JSON.stringify(clean));
      } catch (e) {}
    }

    function markSitePassEquipmentUnsyncedV476(item, reason) {
      if (!item || !item.code) return item;
      item = applyCurrentMemberOwnerForEquipmentSync(item, true);
      item.sitePassServerSyncPending = true;
      item.sitePassServerSyncPendingAt = item.sitePassServerSyncPendingAt || new Date().toISOString();
      item.sitePassServerSyncReason = String(reason || 'registration_pending');
      const rows = readSitePassUnsyncedCodesV476().filter(function(row){ return String(row.code) !== String(item.code); });
      rows.unshift({ code:String(item.code), savedAt:new Date().toISOString(), reason:item.sitePassServerSyncReason });
      writeSitePassUnsyncedCodesV476(rows);
      return item;
    }

    function clearSitePassEquipmentUnsyncedV476(code) {
      const target = String(code || '').trim();
      if (!target) return;
      writeSitePassUnsyncedCodesV476(readSitePassUnsyncedCodesV476().filter(function(row){ return String(row.code || '') !== target; }));
    }

    function getLocalCurrentMemberEquipmentItemsV476() {
      const lists = [];
      try { lists.push(readLocalJsonArray(STORAGE_KEY)); } catch (e) {}
      try { lists.push(Array.isArray(runtimeEquipmentItems) ? runtimeEquipmentItems : []); } catch (e) {}
      try { if (Array.isArray(window.sitePassFastCompletionItems)) lists.push(window.sitePassFastCompletionItems); } catch (e) {}
      try { if (window.sitePassFastCompletionItem) lists.push([window.sitePassFastCompletionItem]); } catch (e) {}
      return filterCurrentMemberEquipmentStorageScope(mergeEquipmentItemLists.apply(null, lists));
    }

    function getSitePassUnsyncedEquipmentItemsV476() {
      const local = getLocalCurrentMemberEquipmentItemsV476();
      const rows = readSitePassUnsyncedCodesV476();
      const codes = new Set(rows.map(function(row){ return String(row.code || ''); }).filter(Boolean));
      // v475에서 등록 직후 사라진 현재 회원 자료도 한 번 복구합니다.
      // 강한 회원 식별자가 일치하고 최근 72시간 이내인 로컬 자료만 복구 대상으로 삼습니다.
      const now = Date.now();
      local.forEach(function(item){
        const t = Date.parse(item.updatedAt || item.createdAt || item.paidAt || '') || 0;
        if (item && item.code && t && now - t <= 72 * 60 * 60 * 1000) codes.add(String(item.code));
      });
      return local.filter(function(item){ return item && codes.has(String(item.code || '')); });
    }

    function scheduleSitePassUnsyncedRetryV476(items) {
      (Array.isArray(items) ? items : []).slice(0, 3).forEach(function(item, index){
        const code = String(item && item.code || '');
        if (!code || sitePassUnsyncedRetryingCodesV476.has(code)) return;
        sitePassUnsyncedRetryingCodesV476.add(code);
        setTimeout(function(){
          const documentUpload = window.SitePassDocument && window.SitePassDocument.upload;
          if (!documentUpload || typeof documentUpload.persistEquipmentDocuments !== 'function') {
            sitePassUnsyncedRetryingCodesV476.delete(code);
            return;
          }
          Promise.resolve(documentUpload.persistEquipmentDocuments(item, 'v476_unsynced_recovery')).then(function(result){
            if (result && result.ok) clearSitePassEquipmentUnsyncedV476(code);
          }).catch(function(){}).finally(function(){ sitePassUnsyncedRetryingCodesV476.delete(code); });
        }, 1200 + index * 900);
      });
    }

    try {
      window.sitePassMarkEquipmentUnsyncedV476 = markSitePassEquipmentUnsyncedV476;
      window.sitePassGetUnsyncedEquipmentItemsV476 = getSitePassUnsyncedEquipmentItemsV476;
    } catch (e) {}

    function normalizeEquipmentNoForSync(value) {
      return String(value || '').replace(/\s+/g, '').trim().toLowerCase();
    }

    function extractEquipmentNoFromTextForSync(text) {
      const raw = String(text || '');
      if (!raw) return '';
      const patterns = [/[0-9]{2,3}\s*[가-힣]\s*[0-9]{4}/g, /[0-9]{2,3}\s*[A-Za-z]\s*[0-9]{4}/g];
      for (const re of patterns) {
        const match = raw.match(re);
        if (match && match[0]) return match[0];
      }
      return '';
    }

    function getDerivedEquipmentNoForSync(item) {
      item = item && typeof item === 'object' ? item : {};
      const directFields = [
        item.equipmentNo, item.equipment_no, item.equipmentNumber, item.equipment_number,
        item.plateNo, item.plate_no, item.registrationNo, item.registration_no, item.regNo, item.reg_no,
        item.vehicleNo, item.vehicle_no, item.machineNo, item.machine_no, item.machineryNo, item.machinery_no,
        item.carNo, item.car_no, item.number, item.no
      ];
      for (const v of directFields) {
        const normalized = normalizeEquipmentNoForSync(v);
        if (normalized) return normalized;
      }
      const snippets = [item.equipmentName, item.equipment_name, item.name, item.title, item.label, item.code, item.qrCode, item.equipmentCode];
      try { if (typeof getItemTitle === 'function') snippets.push(getItemTitle(item)); } catch (e) {}
      try { if (typeof getShareItemLabel === 'function') snippets.push(getShareItemLabel(item)); } catch (e) {}
      try {
        Object.keys(item.docs || {}).forEach(function(key) {
          const doc = item.docs[key] || {};
          snippets.push(doc.title, doc.fileName, doc.name, doc.label);
          (Array.isArray(doc.pages) ? doc.pages : []).slice(0, 5).forEach(function(page) {
            snippets.push(page && (page.fileName || page.name || page.title || page.label));
          });
        });
      } catch (e) {}
      try {
        (Array.isArray(item.documents) ? item.documents : []).slice(0, 20).forEach(function(doc) {
          snippets.push(doc && (doc.title || doc.fileName || doc.name || doc.label || doc.type));
        });
      } catch (e) {}
      for (const text of snippets) {
        const found = normalizeEquipmentNoForSync(extractEquipmentNoFromTextForSync(text));
        if (found) return found;
      }
      return '';
    }

    function hashStringForEquipmentSync(value) {
      const text = String(value || '');
      let hash = 2166136261;
      for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      return Math.abs(hash >>> 0).toString(36).toUpperCase();
    }

    function sanitizeEquipmentCodePartForSync(value, fallback) {
      const raw = String(value || '').replace(/\s+/g, '').toUpperCase();
      const out = raw.replace(/[^0-9A-Z가-힣_-]/g, '').slice(0, 24);
      return out || fallback || 'OLD';
    }

    function makeLegacyResyncEquipmentCodeForSync(item, index) {
      item = item && typeof item === 'object' ? item : {};
      const eqNo = getDerivedEquipmentNoForSync(item);
      const base = sanitizeEquipmentCodePartForSync(eqNo || item.equipmentNo || item.equipmentName || item.name || item.title || item.code, 'OLD');
      const seed = [item.code, item.equipmentNo, item.equipmentName, item.name, item.title, item.createdAt, item.updatedAt, index].join('|');
      return 'SP-MIG-' + base + '-' + hashStringForEquipmentSync(seed).slice(-6);
    }

    function makeStableEquipmentCodeForSync(item) {
      item = item && typeof item === 'object' ? item : {};
      const existing = String(item.code || '').trim();
      if (existing) return existing;
      const eqNo = getDerivedEquipmentNoForSync(item);
      const created = String(item.createdAt || item.created_at || item.updatedAt || item.updated_at || '').replace(/[^0-9a-zA-Z]/g, '').slice(0, 18);
      if (eqNo) return 'eq-' + eqNo + (created ? '-' + created : '');
      return 'eq-auto-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    }

    function ensureEquipmentItemCodeForSync(item) {
      const out = item && typeof item === 'object' ? item : {};
      if (!String(out.code || '').trim()) out.code = makeStableEquipmentCodeForSync(out);
      return out;
    }

    function applyCurrentMemberOwnerForEquipmentSync(item, force) {
      const out = ensureEquipmentItemCodeForSync(item && typeof item === 'object' ? item : {});
      const member = getCurrentSitePassMemberForEquipmentSync();
      if (!member || typeof member !== 'object') return out;
      // v23.7.350: PC 로컬 보관함을 서버로 옮길 때 기존 항목의 오래된 owner 값이 남아 있으면
      // 휴대폰에서 같은 로그인 회원의 장비로 불러오지 못합니다. 일반회원 저장/재동기화는 현재 로그인 회원값으로 확정합니다.
      const memberId = member.id || member.memberId || member.member_id || member.serverMemberId || '';
      const authUid = member.authUserId || member.auth_user_id || member.supabaseAuthUserId || member.userId || member.user_id || '';
      const signupId = member.signupId || member.loginId || member.login_id || member.supabaseLoginId || member.email || '';
      const providerId = member.providerId || member.provider_id || signupId || '';
      if ((force || !out.ownerMemberId) && memberId) out.ownerMemberId = memberId;
      if ((force || !out.ownerAuthUid) && authUid) out.ownerAuthUid = authUid;
      if ((force || !out.owner_auth_uid) && authUid) out.owner_auth_uid = authUid;
      if ((force || !out.ownerAuthUserId) && authUid) out.ownerAuthUserId = authUid;
      if (force || !out.ownerSignupId) out.ownerSignupId = signupId || out.ownerSignupId || '';
      if (force || !out.ownerProviderId) out.ownerProviderId = providerId || out.ownerProviderId || '';
      if (force || !out.ownerName) out.ownerName = member.name || member.fullName || out.ownerName || '';
      if (force || !out.ownerPhone) out.ownerPhone = member.phone || member.phoneNumber || out.ownerPhone || '';
      out.ownerSyncedAt = new Date().toISOString();
      out.ownerSyncMode = 'current-member-v336';
      return out;
    }

    function getLocalEquipmentResyncIdentity(item, sourceIndex, itemIndex) {
      item = item && typeof item === 'object' ? item : {};
      const eqNo = getDerivedEquipmentNoForSync(item);
      if (eqNo) return 'equipmentNo:' + eqNo;
      const code = String(item.code || '').trim();
      const title = String(item.equipmentName || item.equipment_name || item.name || item.title || '').trim();
      const created = String(item.createdAt || item.created_at || item.updatedAt || item.updated_at || '').trim();
      if (code && title) return 'codeTitle:' + code + ':' + title + ':' + created + ':' + String(sourceIndex || 0) + ':' + String(itemIndex || 0);
      if (code) return 'codeWeak:' + code + ':' + String(sourceIndex || 0) + ':' + String(itemIndex || 0);
      return 'auto:' + title + ':' + created + ':' + String(sourceIndex || 0) + ':' + String(itemIndex || 0);
    }

    function getEquipmentItemDataScoreForSync(item) {
      let score = 0;
      try { if (itemHasDownloadableDocData(item)) score += 1000; } catch (e) {}
      try { if (item && item.storageMode && String(item.storageMode).indexOf('supabase') >= 0) score += 500; } catch (e) {}
      try { if (item && item.storageUploadedAt) score += 200; } catch (e) {}
      try { score += Object.keys((item && item.docs) || {}).length; } catch (e) {}
      return score;
    }

    let sitePassLastLocalVisibleEquipmentSyncReport = null;

    function isLocalStorageEquipmentCandidateForSync(obj) {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
      const nested = obj.item_json && typeof obj.item_json === 'object' ? obj.item_json : null;
      if (nested && isLocalStorageEquipmentCandidateForSync(nested)) return true;
      const code = String(obj.code || obj.qr_code || obj.equipment_code || '').trim();
      const eqNo = getDerivedEquipmentNoForSync(obj);
      const title = String(obj.equipmentName || obj.equipment_name || obj.name || obj.title || '').trim();
      const hasDocs = obj.docs && typeof obj.docs === 'object';
      const hasBundle = !!(obj.bundleMeta || obj.workerPeople || obj.managerShareToken || obj.qrLink);
      const hasEquipmentText = /장비|굴착|덤프|크레인|지게차|로더|천공|항타|불도저/.test(title);
      if (hasDocs && (code || eqNo || title || hasBundle)) return true;
      if (code && (eqNo || title || hasBundle)) return true;
      if (eqNo && (hasDocs || hasBundle || hasEquipmentText)) return true;
      return false;
    }

    function collectEquipmentCandidatesDeepForSync(value, out, depth, sourceKey) {
      out = out || [];
      if (depth > 3 || value == null) return out;
      if (Array.isArray(value)) {
        value.forEach(function(v) { collectEquipmentCandidatesDeepForSync(v, out, depth + 1, sourceKey); });
        return out;
      }
      if (typeof value !== 'object') return out;
      if (value.item_json && typeof value.item_json === 'object') {
        const nested = value.item_json;
        if (!nested.code && value.code) nested.code = value.code;
        if (isLocalStorageEquipmentCandidateForSync(nested)) out.push(nested);
      }
      if (isLocalStorageEquipmentCandidateForSync(value)) out.push(value);
      ['items','data','list','rows','records','equipmentItems','storageItems','equipmentList','value'].forEach(function(key) {
        if (value && value[key] !== undefined) collectEquipmentCandidatesDeepForSync(value[key], out, depth + 1, sourceKey);
      });
      // v23.7.350: 구버전 저장구조가 객체 맵 형태일 수 있어 1단계까지만 전체 값을 훑습니다.
      // docs/pages/base64 내부까지 깊게 들어가면 문서페이지를 장비로 오인할 수 있어 제외합니다.
      if (depth <= 1) {
        Object.keys(value || {}).slice(0, 200).forEach(function(key) {
          if (/docs|pages|previewDataUrl|editDataUrl|originalDataUrl|correctedDataUrl|dataUrl/i.test(key)) return;
          collectEquipmentCandidatesDeepForSync(value[key], out, depth + 1, sourceKey);
        });
      }
      return out;
    }

    function getAllSitePassLocalStorageEquipmentSourcesForServerResync() {
      const sources = [];
      const seen = {};
      const keys = [];
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key) keys.push(key);
        }
      } catch (e) {}
      keys.forEach(function(key) {
        const lower = String(key || '').toLowerCase();
        if (!lower.includes('sitepass')) return;
        if (seen[key]) return;
        seen[key] = true;
        let raw = '';
        try { raw = localStorage.getItem(key) || ''; } catch (e) { return; }
        if (!raw || raw.length < 2) return;
        // 너무 무관한 SitePass 설정값은 건너뜁니다.
        if (raw.indexOf('{') !== 0 && raw.indexOf('[') !== 0) return;
        if (!/equipment|장비|docs|qrLink|item_json|equipmentNo|equipment_no|code/i.test(raw.slice(0, 5000))) return;
        try {
          const parsed = JSON.parse(raw);
          const found = collectEquipmentCandidatesDeepForSync(parsed, [], 0, key);
          if (found.length) sources.push({ key:'localStorage:' + key, list:found });
        } catch (e) {}
      });
      return sources;
    }

    function makeLocalVisibleEquipmentSyncReport(sources, items, extra) {
      const report = {
        at:new Date().toISOString(),
        sources:(sources || []).map(function(src) { return { key:String(src && src.key || ''), count:Array.isArray(src && src.list) ? src.list.length : 0 }; }),
        candidateCount:Array.isArray(items) ? items.length : 0,
        candidates:(Array.isArray(items) ? items : []).slice(0, 20).map(function(item, idx) {
          return {
            index:idx + 1,
            code:String(item && item.code || ''),
            equipmentNo:getDerivedEquipmentNoForSync(item),
            title:String(item && (item.equipmentName || item.name || item.title || '') || ''),
            score:getEquipmentItemDataScoreForSync(item),
            source:String(item && item.__sitePassResyncSourceKey || '')
          };
        })
      };
      if (extra && typeof extra === 'object') Object.assign(report, extra);
      sitePassLastLocalVisibleEquipmentSyncReport = report;
      try { window.sitePassLastLocalVisibleEquipmentSyncReport = report; } catch (e) {}
      return report;
    }

    function getLocalVisibleEquipmentSyncReportText() {
      const r = sitePassLastLocalVisibleEquipmentSyncReport || (typeof window !== 'undefined' ? window.sitePassLastLocalVisibleEquipmentSyncReport : null);
      if (!r) return '';
      const saved = r.saved !== undefined ? ' / 서버저장 성공 ' + r.saved + '건' : '';
      const failed = r.failed !== undefined ? ' / 실패 ' + r.failed + '건' : '';
      return 'PC 감지 ' + Number(r.candidateCount || 0) + '건' + saved + failed;
    }

    window.sitePassGetLocalVisibleEquipmentSyncReport = function() { return sitePassLastLocalVisibleEquipmentSyncReport; };
    window.sitePassGetLocalVisibleEquipmentSyncReportText = getLocalVisibleEquipmentSyncReportText;

    function parseSupabaseEquipmentRows(data) {
      let rows = data;
      if (typeof rows === 'string') {
        try { rows = JSON.parse(rows); } catch (e) {}
      }
      if (rows && !Array.isArray(rows) && Array.isArray(rows.items)) rows = rows.items;
      if (rows && !Array.isArray(rows) && Array.isArray(rows.data)) rows = rows.data;
      return Array.isArray(rows) ? rows : [];
    }

    function getSitePassMemberEquipmentRpcParamsV485() {
      const member = getCurrentSitePassMemberForEquipmentSync() || {};
      const loginId = String(member.signupId || member.loginId || member.signup_id || member.login_id || member.supabaseLoginId || '').trim();
      function unique(values) {
        return Array.from(new Set((values || []).map(function(value){ return String(value || '').trim(); }).filter(Boolean)));
      }
      return {
        p_owner_member_ids: unique([
          member.id, member.memberId, member.member_id, member.userId, member.user_id,
          member.authUserId, member.auth_user_id, member.supabaseAuthUserId,
          loginId ? ('SB-' + loginId) : ''
        ]),
        p_owner_signup_ids: unique([
          member.signupId, member.loginId, member.signup_id, member.login_id, member.supabaseLoginId,
          loginId
        ]),
        p_owner_provider_ids: unique([
          member.providerId, member.provider_id,
          loginId ? ('SITEPASS-' + loginId) : '',
          loginId ? ('SITEPASS-LOGIN-' + loginId) : ''
        ])
      };
    }

    function isSitePassMemberEquipmentListRpcMissingV485(error) {
      const code = String(error && error.code || '');
      const message = String(error && (error.message || error.details || error.hint) || '').toLowerCase();
      return code === 'PGRST202' || message.indexOf('could not find the function') >= 0 || message.indexOf('schema cache') >= 0;
    }

    async function loadSitePassMemberEquipmentItemByCodeV541(code) {
      const targetCode = String(code || '').trim();
      const api = window.SitePassSupabaseApi;
      if (!targetCode || !api || typeof api.select !== 'function') return { ok:false, skipped:true };
      try {
        const result = await api.select('sitepass_equipment_items', '*', function(query){
          return query.eq('code', targetCode).eq('is_deleted', false).limit(1);
        });
        if (result && result.error) return { ok:false, error:result.error };
        const row = Array.isArray(result && result.data) ? result.data[0] : null;
        const item = normalizeSupabaseEquipmentRow(row);
        if (!item) return { ok:false, notFound:true };
        const scoped = filterCurrentMemberEquipmentStorageScope([item]);
        if (!scoped.length) return { ok:false, forbidden:true };
        const merged = mergeEquipmentItemLists(getSitePassServerAuthoritativeEquipmentItems(), getServerEquipmentCache(), scoped);
        setSitePassServerAuthoritativeEquipmentItems(merged);
        try { runtimeEquipmentItems = mergeEquipmentItemLists(merged); } catch (e) {}
        try { setServerEquipmentCache(merged); } catch (e) {}
        try { if (window.sitePassArchiveItemSnapshotV538 instanceof Map) window.sitePassArchiveItemSnapshotV538.set(targetCode, item); } catch (e) {}
        return { ok:true, item:item };
      } catch (e) {
        return { ok:false, error:e };
      }
    }
    window.sitePassLoadMemberEquipmentItemByCodeV541 = loadSitePassMemberEquipmentItemByCodeV541;

    async function syncSupabaseMyEquipmentItems(silent, forceRefresh) {
      const supabaseApi = window.SitePassSupabaseApi;
      if (!supabaseApi) return { skipped:true, error:'Supabase API 연결 없음' };
      // v23.7.541: 로그인 직후 이미 시작된 첫 동기화를 상세보기에서 다시 호출하면
      // '동기화 중'으로 건너뛰지 않고 같은 작업이 끝날 때까지 함께 기다립니다.
      if (sitePassMemberEquipmentSyncing) return await waitForSitePassMemberEquipmentSyncV541(12000);
      if (!shouldSyncSupabaseMyEquipmentItemsForCurrentContext()) return { skipped:true, reason:'not_member_context' };
      // v23.7.495: 방금 성공한 서버 조회를 화면 이동 때마다 다시 실행하지 않습니다.
      // 캐시 화면은 즉시 표시하고, 최신 조회는 최대 1분에 한 번만 수행합니다.
      if (!forceRefresh && silent && Number(sitePassMemberEquipmentSyncedAt || 0) > 0 && (Date.now() - Number(sitePassMemberEquipmentSyncedAt || 0)) < 60000) {
        return { skipped:true, reason:'recent_member_sync', cached:true };
      }
      try {
        const cachedVisibleV520 = primeSitePassMemberEquipmentCacheV520();
        if (cachedVisibleV520.length) {
          try { updateHomeRegistrationButton(); } catch (e) {}
          try { refreshMemberUi(); } catch (e) {}
          try {
            if (sitePassCurrentScreenId === 'listScreen' && !window.sitePassFastCompletingRegistration) renderList();
            if (sitePassCurrentScreenId === 'homeScreen' && typeof window.renderSitePassAppHome430 === 'function') window.renderSitePassAppHome430();
          } catch (e) {}
        }
      } catch (e) {}
      sitePassMemberEquipmentSyncing = true;
      window.sitePassMemberEquipmentInitialSyncPendingV491 = true;
      window.sitePassMemberEquipmentInitialSyncErrorV491 = false;
      try {
        let data = null;
        let error = null;
        if (supabaseApi.rpc) {
          const rpcParams = getSitePassMemberEquipmentRpcParamsV485();
          const hasMemberKey = rpcParams.p_owner_member_ids.length || rpcParams.p_owner_signup_ids.length || rpcParams.p_owner_provider_ids.length;
          if (!hasMemberKey) {
            error = { code:'SITEPASS_MEMBER_SCOPE_EMPTY', message:'현재 로그인 회원 식별값을 확인할 수 없습니다.' };
          } else {
            // v23.7.543: 읽기 전용 회원 보관함 RPC는 공통 오류 모니터에서
            // 일시적 Failed to fetch를 최대 2회 자동 재시도한 최종 결과만 전달합니다.
            const rpcResult = await supabaseApi.rpc('sitepass_list_member_equipment_items_v485', rpcParams);
            error = rpcResult && rpcResult.error ? rpcResult.error : null;
            data = rpcResult ? rpcResult.data : null;
          }
          if (error) console.warn('내 보관함 회원별 서버목록 RPC 실패:', error);
        }
        const rows = parseSupabaseEquipmentRows(data);
        if (error) {
          if (isSitePassMemberEquipmentListRpcMissingV485(error)) {
            sitePassEquipmentSyncMessage = '회원별 보관함 조회용 Supabase SQL을 먼저 실행해주세요.';
          } else {
            sitePassEquipmentSyncMessage = '내 보관함 서버목록 불러오기 실패: ' + (error.message || JSON.stringify(error));
          }
          window.sitePassMemberEquipmentInitialSyncErrorV491 = true;
          if (!silent) alert(sitePassEquipmentSyncMessage);
          return { ok:false, error };
        }
        const normalizedServerRows = rows.map(normalizeSupabaseEquipmentRow).filter(Boolean);

        const serverItems = sitePassStep103FilterDraftFromActiveListV792(
          filterCurrentMemberEquipmentStorageScope(normalizedServerRows)
        );

        const serverCodes = new Set(serverItems.map(function(item){ return String(item && item.code || ''); }).filter(Boolean));
        try {
          console.info('[SitePass 보관함 동기화]', {
            rpcRows: normalizedServerRows.length,
            currentMemberRows: serverItems.length,
            currentMember: getCurrentSitePassMemberStrongStorageScopeKeys(),
            rpcScope: getSitePassMemberEquipmentRpcParamsV485()
          });
        } catch (e) {}
        readSitePassUnsyncedCodesV476().forEach(function(row){ if (serverCodes.has(String(row.code || ''))) clearSitePassEquipmentUnsyncedV476(row.code); });
        const unsyncedItems = getSitePassUnsyncedEquipmentItemsV476().filter(function(item){ return !serverCodes.has(String(item && item.code || '')); });
        const visibleItems = sitePassStep103FilterDraftFromActiveListV792(
          mergeEquipmentItemLists(serverItems, unsyncedItems)
        );
        try { setServerEquipmentCache(serverItems); } catch (e) {}
        setSitePassServerAuthoritativeEquipmentItems(visibleItems);
        try { runtimeEquipmentItems = mergeEquipmentItemLists(visibleItems); } catch (e) { runtimeEquipmentItems = Array.isArray(visibleItems) ? visibleItems.slice(0, 100) : []; }
        sitePassMemberEquipmentSyncedAt = Date.now();
        if (unsyncedItems.length) scheduleSitePassUnsyncedRetryV476(unsyncedItems);
        if (!visibleItems.length) {
          sitePassEquipmentSyncMessage = '서버 기준 보관함: 저장된 내 장비가 없습니다.';
          try { updateHomeRegistrationButton(); } catch (e) {}
          try { refreshMemberUi(); } catch (e) {}
          try { if (sitePassCurrentScreenId === 'listScreen' && !window.sitePassFastCompletingRegistration) renderList(); } catch (e) {}
          return { ok:true, count:0, visibleCount:0 };
        }
        sitePassEquipmentSyncMessage = unsyncedItems.length ? ('보관함: 서버 ' + serverItems.length + '건 / 저장 확인 중 ' + unsyncedItems.length + '건') : ('서버 기준 보관함: 서버 ' + serverItems.length + '건 표시');
        try { updateHomeRegistrationButton(); } catch (e) {}
        try { refreshMemberUi(); } catch (e) {}
        try {
          if (sitePassCurrentScreenId === 'listScreen' && !window.sitePassFastCompletingRegistration) renderList();
        } catch (e) {}
        return { ok:true, count:serverItems.length, visibleCount:visibleItems.length, pendingCount:unsyncedItems.length };
      } catch (e) {
        sitePassEquipmentSyncMessage = '내 보관함 서버목록 불러오기 예외: ' + (e?.message || e);
        window.sitePassMemberEquipmentInitialSyncErrorV491 = true;
        if (!silent) alert(sitePassEquipmentSyncMessage);
        return { ok:false, error:e };
      } finally {
        sitePassMemberEquipmentSyncing = false;
        window.sitePassMemberEquipmentInitialSyncPendingV491 = false;
        const syncWaitersV541 = sitePassMemberEquipmentSyncWaitersV541.slice();
        sitePassMemberEquipmentSyncWaitersV541.length = 0;
        syncWaitersV541.forEach(function(resolveWaiter){
          try { resolveWaiter({ ok:!window.sitePassMemberEquipmentInitialSyncErrorV491, waited:true, syncedAt:Date.now() }); } catch (e) {}
        });
        try { window.dispatchEvent(new CustomEvent('sitepass-member-equipment-sync-v491')); } catch (e) {}
        try {
          const visible = Array.from(document.querySelectorAll('.screen')).find(function(screen){ return !screen.classList.contains('hidden'); });
          if (visible && visible.id === 'listScreen' && typeof renderList === 'function' && !window.sitePassFastCompletingRegistration) renderList();
          if (visible && visible.id === 'homeScreen' && typeof window.renderSitePassAppHome430 === 'function') window.renderSitePassAppHome430();
        } catch (e) {}
      }
    }
    window.syncSupabaseMyEquipmentItems = syncSupabaseMyEquipmentItems;


    function getLocalVisibleEquipmentItemsForServerResync() {
      // v23.7.350: PC 보관함에는 3대가 보이는데 서버 저장은 1건만 되는 경우를 막습니다.
      const sources = [];
      function pushSource(keyName, list) {
        if (Array.isArray(list) && list.length) sources.push({ key:keyName || '', list:list });
      }
      try { pushSource('STORAGE_KEY', readLocalJsonArray(STORAGE_KEY)); } catch (e) {}
      try { pushSource('PREV_STORAGE_KEY', readLocalJsonArray(PREV_STORAGE_KEY)); } catch (e) {}
      try { pushSource('PREV_STORAGE_KEY_2', readLocalJsonArray(PREV_STORAGE_KEY_2)); } catch (e) {}
      try { pushSource('PREV_STORAGE_KEY_3', readLocalJsonArray(PREV_STORAGE_KEY_3)); } catch (e) {}
      try { pushSource('PREV_STORAGE_KEY_4', readLocalJsonArray(PREV_STORAGE_KEY_4)); } catch (e) {}
      try { pushSource('PREV_STORAGE_KEY_5', readLocalJsonArray(PREV_STORAGE_KEY_5)); } catch (e) {}
      try { pushSource('PREV_STORAGE_KEY_6', readLocalJsonArray(PREV_STORAGE_KEY_6)); } catch (e) {}
      try { pushSource('PREV_STORAGE_KEY_7', readLocalJsonArray(PREV_STORAGE_KEY_7)); } catch (e) {}
      try { pushSource('runtimeEquipmentItems', Array.isArray(runtimeEquipmentItems) ? runtimeEquipmentItems : []); } catch (e) {}
      try {
        getAllSitePassLocalStorageEquipmentSourcesForServerResync().forEach(function(src) {
          pushSource(src.key, src.list);
        });
      } catch (e) { console.warn('PC 보관함 전체 localStorage 스캔 실패:', e); }
      const map = new Map();
      sources.forEach(function(source, sourceIndex) {
        (Array.isArray(source.list) ? source.list : []).forEach(function(raw, itemIndex) {
          if (!raw || sitePassEquipmentStatusLooksDeleted(raw)) return;
          const item = ensureEquipmentItemCodeForSync(raw);
          if (!item || item.sitePassEmptyQrBlocked || item.emptyQrBlocked) return;
          const eqNo = getDerivedEquipmentNoForSync(item);
          if (eqNo && !item.equipmentNo) item.equipmentNo = eqNo;
          item.__sitePassResyncSourceIndex = sourceIndex;
          item.__sitePassResyncItemIndex = itemIndex;
          item.__sitePassResyncSourceKey = source.key || '';
          const identity = getLocalEquipmentResyncIdentity(item, sourceIndex, itemIndex);
          if (!identity) return;
          const prev = map.get(identity);
          if (!prev) { map.set(identity, item); return; }
          const prevScore = getEquipmentItemDataScoreForSync(prev);
          const nextScore = getEquipmentItemDataScoreForSync(item);
          if (nextScore > prevScore) { map.set(identity, item); return; }
          if (nextScore === prevScore && String(item.updatedAt || item.createdAt || '') > String(prev.updatedAt || prev.createdAt || '')) map.set(identity, item);
        });
      });
      const foundItems = Array.from(map.values()).sort(function(a,b){
        return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));
      });
      const report = makeLocalVisibleEquipmentSyncReport(sources, foundItems);
      try { console.info('[SitePass v23.7.350] PC 보관함 서버동기화 후보:', report); } catch (e) {}
      return foundItems;
    }

    function ensureUniqueEquipmentCodeForServerResync(item, index, usedCodes) {
      item = item && typeof item === 'object' ? item : {};
      usedCodes = usedCodes || {};
      let code = String(item.code || '').trim();
      const eqNo = getDerivedEquipmentNoForSync(item);
      if (eqNo && !item.equipmentNo) item.equipmentNo = eqNo;
      const alreadyUsed = code && usedCodes[code];
      const weakAutoCode = !code || /^eq-auto-|^eq-등록장비|^eq-장비|^undefined|null$/i.test(code);
      if (alreadyUsed || weakAutoCode) {
        code = makeLegacyResyncEquipmentCodeForSync(item, index);
        let bump = 1;
        const base = code;
        while (usedCodes[code]) {
          bump += 1;
          code = base + '-' + bump;
        }
        item.code = code;
        item.qrLink = makeQrLink(code);
        item.resyncMigratedCode = true;
        item.resyncMigratedAt = new Date().toISOString();
      }
      if (code) usedCodes[code] = true;
      return item;
    }

    async function prepareLocalEquipmentItemForServerResync(item, index, usedCodes) {
      item = item && typeof item === 'object' ? item : {};
      let patched = JSON.parse(JSON.stringify(item || {}));
      patched = ensureUniqueEquipmentCodeForServerResync(patched, index || 0, usedCodes || {});
      patched = applyCurrentMemberOwnerForEquipmentSync(patched, true);
      patched.updatedAt = patched.updatedAt || new Date().toISOString();
      if (itemHasDownloadableDocData(patched)) {
        try {
          const storageItem = await uploadEquipmentItemDocsToSupabaseStorage(patched);
          return stripItemDataUrlsForServerStorage(storageItem);
        } catch (e) {
          console.warn('기존 보관함 항목 Storage 재동기화 실패, 목록정보만 저장합니다:', patched.code, e);
          return makeStorageTinyItem(patched);
        }
      }
      return makeStorageTinyItem(patched);
    }

    async function syncLocalVisibleEquipmentItemsToSupabaseForCurrentMember(forceAlert) {
      // v23.7.350: PC에는 보이지만 휴대폰에는 안 보이는 기존 보관함 항목을 서버에 다시 저장합니다.
      // 이 작업은 PC에서 한 번 실행해야 휴대폰이 같은 계정으로 서버 목록을 불러올 수 있습니다.
      const supabaseApi = window.SitePassSupabaseApi;
      if (!supabaseApi) {
        if (forceAlert) alert('Supabase 연결이 없어 서버 동기화를 할 수 없습니다.');
        return { ok:false, error:'Supabase 연결 없음' };
      }
      if (!(typeof isMemberLoggedIn === 'function' && isMemberLoggedIn())) {
        if (forceAlert) alert('일반회원 로그인 후 서버 동기화를 실행해주세요.');
        return { ok:false, error:'회원 로그인 필요' };
      }
      if (typeof isAdminLoggedIn === 'function' && isAdminLoggedIn()) {
        if (forceAlert) alert('관리자 화면이 아니라 일반회원 보관함에서 실행해주세요.');
        return { ok:false, error:'관리자 모드 제외' };
      }
      // v23.7.350: 기존 PC localStorage 자료 자동/수동 재업로드를 기본 중단합니다.
      // 예전 자료를 살리려다 삭제한 장비가 다시 살아나는 문제가 반복되어,
      // 앞으로 보관함은 서버가 100% 기준입니다. 기존자료 복구는 별도 1회성 기능으로 분리합니다.
      if (!window.SITEPASS_ALLOW_LEGACY_LOCAL_IMPORT) {
        sitePassEquipmentSyncMessage = '서버 기준 보관함: PC 로컬 자동동기화 중단';
        if (forceAlert) alert('서버 기준 보관함으로 전환했습니다.\n\nPC에만 남은 예전자료 자동동기화는 삭제/중복 오류를 막기 위해 중단했습니다. 기존자료 복구는 별도 복구 기능으로 분리해서 진행해야 합니다.');
        return { skipped:true, reason:'server_authoritative_mode_no_legacy_import' };
      }
      const candidates = getLocalVisibleEquipmentItemsForServerResync();
      if (!candidates.length) {
        if (forceAlert) alert('서버로 동기화할 보관함 항목이 없습니다.');
        return { ok:true, count:0 };
      }
      sitePassEquipmentSyncMessage = 'PC 보관함 서버 동기화 중: 0/' + candidates.length;
      let saved = 0;
      let failed = 0;
      const failedCodes = [];
      const usedCodes = {};
      const limit = 200;
      for (let i = 0; i < Math.min(candidates.length, limit); i++) {
        const item = candidates[i];
        try {
          const serverItem = await prepareLocalEquipmentItemForServerResync(item, i, usedCodes);
          const result = await saveEquipmentItemToSupabase(serverItem, 'manual_or_auto_pc_to_server_resync_v336');
          if (result && result.ok) saved++;
          else { failed++; failedCodes.push(item.code || item.equipmentNo || ('#' + (i+1))); }
          if ((i + 1) % 3 === 0) sitePassEquipmentSyncMessage = 'PC 보관함 서버 동기화 중: ' + (i + 1) + '/' + Math.min(candidates.length, limit);
        } catch (e) {
          failed++;
          failedCodes.push(item.code || item.equipmentNo || ('#' + (i+1)));
          console.warn('PC 보관함 서버 동기화 실패:', item && item.code, e);
        }
      }
      try {
        const prevReport = sitePassLastLocalVisibleEquipmentSyncReport || {};
        makeLocalVisibleEquipmentSyncReport([{ key:'candidates', list:candidates }], candidates, { saved:saved, failed:failed, failedCodes:failedCodes.slice(0, 20) });
        if (prevReport && prevReport.sources) sitePassLastLocalVisibleEquipmentSyncReport.sources = prevReport.sources;
      } catch (e) {}
      try { console.info('[SitePass v23.7.350] PC 보관함 서버동기화 결과:', sitePassLastLocalVisibleEquipmentSyncReport); } catch (e) {}
      try { await syncSupabaseMyEquipmentItems(true); } catch (e) {}
      try { if (sitePassCurrentScreenId === 'listScreen') renderList(); } catch (e) {}
      sitePassEquipmentSyncMessage = 'PC 보관함 서버 동기화 완료: 성공 ' + saved + '건 / 실패 ' + failed + '건';
      if (forceAlert) {
        alert('PC 보관함 서버 동기화가 끝났습니다.\n\n성공: ' + saved + '건\n실패: ' + failed + '건' + (failedCodes.length ? '\n\n실패 코드: ' + failedCodes.slice(0, 8).join(', ') : '') + '\n\n이제 휴대폰에서 같은 계정으로 보관함을 새로고침해 확인해주세요.');
      }
      return { ok: failed === 0, saved, failed };
    }

    window.sitePassSyncLocalVisibleEquipmentItemsToSupabaseForCurrentMember = syncLocalVisibleEquipmentItemsToSupabaseForCurrentMember;

    let sitePassAutoLocalVisibleEquipmentSyncing = false;
    let sitePassAutoLocalVisibleEquipmentLastStartedAt = 0;

    function getAutoLocalVisibleEquipmentSyncKey() {
      const member = getCurrentSitePassMemberForEquipmentSync();
      const id = member && (member.id || member.authUserId || member.signupId || member.loginId || member.providerId || member.email);
      return 'sitepass_auto_local_equipment_resync_v336_' + String(id || 'anonymous');
    }

    function buildAutoLocalVisibleEquipmentSyncSignature(candidates) {
      return (Array.isArray(candidates) ? candidates : []).map(function(item) {
        return [
          getDerivedEquipmentNoForSync(item),
          String(item && item.code || ''),
          String(item && (item.updatedAt || item.createdAt || '')),
          String(getEquipmentItemDataScoreForSync(item))
        ].join(':');
      }).join('|').slice(0, 4000);
    }

    async function sitePassAutoSyncLocalVisibleEquipmentItemsToSupabase(reason) {
      // v23.7.350: 서버 100% 기준 전환.
      // 로그인/홈/보관함 진입 시 PC localStorage 장비를 자동으로 서버에 다시 올리지 않습니다.
      // 이 자동 재업로드가 삭제된 장비를 다시 살리고, 다른 PC/휴대폰 목록을 꼬이게 만든 핵심 원인이었습니다.
      sitePassEquipmentSyncMessage = '서버 기준 보관함: PC 로컬 자동동기화 중단';
      return { skipped:true, reason:'server_authoritative_mode', source:String(reason || '') };
    }

    window.sitePassAutoSyncLocalVisibleEquipmentItemsToSupabase = sitePassAutoSyncLocalVisibleEquipmentItemsToSupabase;

// ---- merged from app-register-share-payment-07.js ----
// SitePass v23.7.350 - app-register-share-payment finer split (07/15)
let sitePassStorageQuotaNoticeShownV496 = false;
    function setItems(items) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
        return true;
      } catch (error) {
        // v23.7.496: 같은 동작에서 전체 장비목록 저장을 여러 번 시도하면
        // 휴대폰 콘솔 경고와 처리 지연만 반복됩니다. 안내는 한 번만 남깁니다.
        if (!sitePassStorageQuotaNoticeShownV496) {
          sitePassStorageQuotaNoticeShownV496 = true;
          console.info('브라우저 저장공간이 부족해 사진 포함 로컬 저장은 생략하고 서버 자료를 사용합니다.');
        }
        return false;
      }
    }

    function rememberRuntimeEquipmentItems(items) {
      try {
        runtimeEquipmentItems = mergeEquipmentItemLists(runtimeEquipmentItems, Array.isArray(items) ? items : []);
      } catch (e) {
        runtimeEquipmentItems = Array.isArray(items) ? items.slice(0, 20) : [];
      }
    }


    function getSitePassStorageBucketName() {
      try { return (window.SITEPASS_DB_CONFIG && window.SITEPASS_DB_CONFIG.storageBucket) || 'sitepass-documents'; }
      catch (e) { return 'sitepass-documents'; }
    }

    function isDataUrlAttachment(value) {
      return String(value || '').indexOf('data:') === 0;
    }

    function isBlobUrlAttachment(value) {
      return String(value || '').indexOf('blob:') === 0;
    }

    function getAttachmentUrlFromPageOrDoc(obj) {
      obj = obj && typeof obj === 'object' ? obj : {};
      return obj.previewDataUrl || obj.editDataUrl || obj.correctedDataUrl || obj.originalDataUrl ||
        obj.fileDataUrl || obj.dataUrl || obj.fileObjectUrl || obj.blobUrl ||
        obj.fileUrl || obj.file_url || obj.downloadUrl || obj.download_url ||
        obj.storagePublicUrl || obj.storage_public_url || obj.publicUrl || obj.public_url || obj.url || obj.src || '';
    }

    function getStoredAttachmentUrl(obj) {
      obj = obj && typeof obj === 'object' ? obj : {};
      return obj.fileUrl || obj.file_url || obj.downloadUrl || obj.download_url || obj.storagePublicUrl || obj.storage_public_url ||
        obj.publicUrl || obj.public_url || obj.previewUrl || obj.preview_url || obj.signedUrl || obj.signed_url || obj.url ||
        obj.previewDataUrl || obj.editDataUrl || '';
    }


    function getStoredAttachmentPath(obj) {
      obj = obj && typeof obj === 'object' ? obj : {};
      return String(obj.storagePath || obj.storage_path || obj.objectPath || obj.object_path || '').replace(/^\/+/, '').trim();
    }

    function getStoredAttachmentBucket(obj) {
      obj = obj && typeof obj === 'object' ? obj : {};
      return String(obj.storageBucket || obj.storage_bucket || obj.bucket || getSitePassStorageBucketName()).trim() || getSitePassStorageBucketName();
    }

    let sitePassStorageUploadStartedAtV517 = 0;

    function setSitePassRegistrationUploadBusyV515(busy, text) {
      const button = document.getElementById('saveBundleButton');
      if (button) {
        if (!button.dataset.normalTextV515) button.dataset.normalTextV515 = button.textContent || '등록완료';
        button.disabled = !!busy;
        button.setAttribute('aria-busy', busy ? 'true' : 'false');
        button.textContent = busy ? (text || '서류 저장중') : (button.dataset.normalTextV515 || '등록완료');
      }
      let box = document.getElementById('sitePassStorageUploadProgressV515');
      if (busy && !box) {
        sitePassStorageUploadStartedAtV517 = Date.now();
        box = document.createElement('div');
        box.id = 'sitePassStorageUploadProgressV515';
        box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.52);display:flex;align-items:center;justify-content:center;padding:20px;';
        box.innerHTML = '<div style="width:min(420px,100%);background:#fff;border-radius:18px;padding:22px;box-shadow:0 24px 70px rgba(15,23,42,.28);text-align:center"><div style="font-size:18px;font-weight:900;color:#0f172a;margin-bottom:8px">서류 저장중</div><div data-progress-text style="font-size:14px;line-height:1.55;color:#475569">업로드를 준비하고 있습니다.</div><div style="height:9px;background:#e2e8f0;border-radius:999px;overflow:hidden;margin-top:14px"><div data-progress-bar style="height:100%;width:3%;background:#f2b705;border-radius:999px;transition:width .2s ease"></div></div><div style="font-size:12px;color:#64748b;margin-top:10px">서류 저장이 끝나면 등록완료됩니다.</div></div>';
        document.body.appendChild(box);
      }
      if (!busy && box) {
        box.remove();
        sitePassStorageUploadStartedAtV517 = 0;
      }
      if (busy && box && text) {
        const t = box.querySelector('[data-progress-text]');
        if (t) t.textContent = text;
      }
    }

    function updateSitePassRegistrationUploadProgressV515(current, total, label) {
      const box = document.getElementById('sitePassStorageUploadProgressV515');
      if (!box) return;
      const safeTotal = Math.max(1, Number(total || 1));
      const safeCurrent = Math.max(0, Math.min(safeTotal, Number(current || 0)));
      const percent = Math.max(3, Math.round((safeCurrent / safeTotal) * 100));
      const bar = box.querySelector('[data-progress-bar]');
      const text = box.querySelector('[data-progress-text]');
      const elapsedSeconds = sitePassStorageUploadStartedAtV517 ? Math.max(0, (Date.now() - sitePassStorageUploadStartedAtV517) / 1000) : 0;
      const remainingSeconds = safeCurrent > 0 && safeCurrent < safeTotal
        ? Math.max(1, Math.ceil((elapsedSeconds / safeCurrent) * (safeTotal - safeCurrent)))
        : 0;
      const remainingText = remainingSeconds ? ' · 약 ' + remainingSeconds + '초 남음' : '';
      if (bar) bar.style.width = percent + '%';
      if (text) text.textContent = (label ? label + ' · ' : '') + safeCurrent + '/' + safeTotal + '개' + remainingText;
      const button = document.getElementById('saveBundleButton');
      if (button) button.textContent = '서류 저장중 ' + safeCurrent + '/' + safeTotal;
    }

    function sanitizeStoragePathPart(value, fallback) {
      const text = String(value || fallback || 'file').trim();
      const safe = text.replace(/[^0-9a-zA-Z가-힣._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80);
      return safe || String(fallback || 'file');
    }

    function guessExtensionFromDataUrl(value, fileName) {
      const text = String(value || '');
      const name = String(fileName || '').toLowerCase();
      if (name.endsWith('.pdf')) return 'pdf';
      if (name.endsWith('.png')) return 'png';
      if (name.endsWith('.webp')) return 'webp';
      if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'jpg';
      const match = text.match(/^data:([^;]+);base64,/i);
      const mime = match ? match[1].toLowerCase() : '';
      if (mime.indexOf('pdf') >= 0) return 'pdf';
      if (mime.indexOf('png') >= 0) return 'png';
      if (mime.indexOf('webp') >= 0) return 'webp';
      return 'jpg';
    }

    function dataUrlToBlob(value) {
      const text = String(value || '');
      const match = text.match(/^data:([^;]+);base64,(.*)$/i);
      if (!match) return null;
      const mime = match[1] || 'application/octet-stream';
      const binary = atob(match[2] || '');
      const len = binary.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
      return new Blob([bytes], { type:mime });
    }

    async function attachmentValueToBlob(value) {
      const text = String(value || '');
      if (isDataUrlAttachment(text)) return dataUrlToBlob(text);
      if (isBlobUrlAttachment(text)) {
        try { return await fetch(text).then(r => r.blob()); } catch (e) { return null; }
      }
      return null;
    }

    function waitSitePassStorageV517(ms) {
      return new Promise(function(resolve) { setTimeout(resolve, Math.max(0, Number(ms || 0))); });
    }

    function isTransientStorageErrorV517(error) {
      const message = String(error && (error.message || error.error_description || error) || '');
      return /network|fetch|timeout|timed out|connection|502|503|504|temporar|failed to fetch/i.test(message);
    }

    async function verifyStorageObjectV517(supabaseApi, bucket, path) {
      if (!supabaseApi || typeof supabaseApi.storageExists !== 'function') return { exists:true, skipped:true };
      let result = await supabaseApi.storageExists(bucket, path);
      if (result && result.exists) return result;
      await waitSitePassStorageV517(450);
      result = await supabaseApi.storageExists(bucket, path);
      return result || { exists:false, error:{ message:'Storage 확인 응답 없음' } };
    }

    async function runStorageTasksV517(tasks, limit, worker) {
      const queue = Array.isArray(tasks) ? tasks : [];
      const concurrency = Math.max(1, Math.min(Number(limit || 1), queue.length || 1));
      let cursor = 0;
      async function runWorker() {
        while (true) {
          const index = cursor++;
          if (index >= queue.length) return;
          await worker(queue[index], index);
        }
      }
      const workers = [];
      for (let i = 0; i < concurrency; i++) workers.push(runWorker());
      await Promise.all(workers);
    }

    async function uploadSingleDocPageToSupabaseStorage(item, docKey, doc, page, pageIndex) {
      const supabaseApi = window.SitePassSupabaseApi;
      if (!supabaseApi || typeof supabaseApi.storageUpload !== 'function') return { ok:false, error:'Supabase Storage API 없음' };
      const embeddedValues = [
        page && page.previewDataUrl, page && page.editDataUrl, page && page.correctedDataUrl, page && page.originalDataUrl, page && page.fileDataUrl, page && page.dataUrl, page && page.fileObjectUrl, page && page.blobUrl,
        doc && doc.previewDataUrl, doc && doc.editDataUrl, doc && doc.correctedDataUrl, doc && doc.originalDataUrl, doc && doc.fileDataUrl, doc && doc.dataUrl, doc && doc.fileObjectUrl, doc && doc.blobUrl
      ];
      const source = embeddedValues.find(function(value){ return isDataUrlAttachment(value) || isBlobUrlAttachment(value); }) || '';
      const existingPath = getStoredAttachmentPath(page) || getStoredAttachmentPath(doc);
      const existingBucket = getStoredAttachmentBucket(page && getStoredAttachmentPath(page) ? page : doc);

      // 이미 Storage 경로가 있는 자료도 마지막 일괄 확인 단계에서 같은 방식으로 검증합니다.
      if (!source && existingPath) {
        const existingPublicUrl = typeof supabaseApi.storageResolveUrl === 'function'
          ? await supabaseApi.storageResolveUrl(existingBucket, existingPath, { preferSigned:true })
          : (typeof supabaseApi.storagePublicUrl === 'function' ? supabaseApi.storagePublicUrl(existingBucket, existingPath) : (getStoredAttachmentUrl(page) || getStoredAttachmentUrl(doc)));
        return { ok:true, existing:true, needsVerify:true, bucket:existingBucket, path:existingPath, publicUrl:existingPublicUrl };
      }

      if (!source) {
        return { ok:false, reattachRequired:true, error:'원본 파일 데이터가 없습니다. 이 서류를 다시 첨부해주세요.' };
      }
      const blob = await attachmentValueToBlob(source);
      if (!blob || !blob.size) return { ok:false, error:'첨부파일을 업로드 형식으로 변환하지 못했습니다.' };
      const bucket = getSitePassStorageBucketName();
      const owner = sanitizeStoragePathPart(item.ownerSignupId || item.ownerProviderId || item.ownerMemberId || 'anonymous', 'owner');
      const code = sanitizeStoragePathPart(item.code || item.equipmentNo || ('draft_' + Date.now()), 'code');
      const docPart = sanitizeStoragePathPart(docKey || doc.key || 'document', 'document');
      const ext = guessExtensionFromDataUrl(source, (page && page.fileName) || doc.fileName || 'document.jpg');
      const pageId = sanitizeStoragePathPart((page && page.id) || ('page_' + (pageIndex + 1)), 'page_' + (pageIndex + 1));
      const uniqueId = Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
      const path = owner + '/' + code + '/' + docPart + '/' + pageId + '_' + uniqueId + '.' + ext;
      const options = { upsert:false, cacheControl:'31536000', contentType: blob.type || undefined };
      let result = await supabaseApi.storageUpload(bucket, path, blob, options);

      // 네트워크성 실패만 한 번 재시도합니다. 정책 오류는 즉시 사용자에게 보여줍니다.
      if (result && result.error && isTransientStorageErrorV517(result.error)) {
        const firstProbe = await verifyStorageObjectV517(supabaseApi, bucket, path);
        if (firstProbe && firstProbe.exists) {
          const recoveredUrl = typeof supabaseApi.storageResolveUrl === 'function'
            ? await supabaseApi.storageResolveUrl(bucket, path, { preferSigned:true, forceRefresh:true })
            : (typeof supabaseApi.storagePublicUrl === 'function' ? supabaseApi.storagePublicUrl(bucket, path) : '');
          return { ok:true, uploaded:true, needsVerify:false, verified:true, recovered:true, bucket:bucket, path:path, publicUrl:recoveredUrl };
        }
        await waitSitePassStorageV517(500);
        result = await supabaseApi.storageUpload(bucket, path, blob, options);
      }
      if (result && result.error) return { ok:false, error:result.error };

      const publicUrl = (typeof supabaseApi.storageResolveUrl === 'function')
        ? await supabaseApi.storageResolveUrl(bucket, path, { preferSigned:true, forceRefresh:true })
        : ((typeof supabaseApi.storagePublicUrl === 'function') ? supabaseApi.storagePublicUrl(bucket, path) : '');
      if (!publicUrl) return { ok:false, error:'Storage 파일주소를 만들지 못했습니다.' };
      return { ok:true, uploaded:true, needsVerify:true, verified:false, bucket:bucket, path:path, publicUrl:publicUrl };
    }

    function applyStorageUploadResultToPage(page, result) {
      if (!page || !result || !result.ok || !result.publicUrl) return page;
      page.storageBucket = result.bucket || page.storageBucket || '';
      page.storagePath = result.path || page.storagePath || '';
      page.storagePublicUrl = '';
      page.publicUrl = '';
      page.signedUrl = result.publicUrl;
      page.storageAccessUrl = result.publicUrl;
      page.storageAccessExpiresAt = Date.now() + Number((window.SITEPASS_DB_CONFIG && window.SITEPASS_DB_CONFIG.storageSignedUrlTtlSeconds) || 900) * 1000;
      page.fileUrl = result.publicUrl;
      page.downloadUrl = result.publicUrl;
      page.previewDataUrl = result.publicUrl;
      page.editDataUrl = result.publicUrl;
      page.originalDataUrl = '';
      page.correctedDataUrl = '';
      page.previewChoice = 'storage';
      page.storageSavedAt = new Date().toISOString();
      return page;
    }

    function stripDocDataUrlsForServerStorage(doc) {
      doc = doc && typeof doc === 'object' ? doc : {};
      const clone = Object.assign({}, doc);
      const urlKeys = [
        'previewDataUrl','editDataUrl','originalDataUrl','correctedDataUrl','fileDataUrl','dataUrl','fileObjectUrl','blobUrl',
        'fileUrl','file_url','downloadUrl','download_url','storagePublicUrl','storage_public_url','publicUrl','public_url',
        'previewUrl','preview_url','signedUrl','signed_url','storageAccessUrl','url','src','imageUrl','image_url'
      ];
      function pathOnly(value) {
        const out = Object.assign({}, value || {});
        urlKeys.forEach(function(key){ if (key in out) out[key] = ''; });
        if (out.storagePath || out.storage_path) {
          out.storagePath = String(out.storagePath || out.storage_path || '').replace(/^\/+/, '');
          out.storageBucket = String(out.storageBucket || out.storage_bucket || getSitePassStorageBucketName());
          out.storageMode = 'supabase-storage-signed-v523';
        }
        delete out.storageAccessExpiresAt;
        return out;
      }
      const clean = pathOnly(clone);
      clean.pages = (Array.isArray(doc.pages) ? doc.pages : []).map(pathOnly);
      const firstStored = clean.pages.find(function(page){ return !!String(page.storagePath || '').trim(); }) || null;
      if (firstStored) {
        clean.storageBucket = firstStored.storageBucket || clean.storageBucket || getSitePassStorageBucketName();
        clean.storagePath = firstStored.storagePath || clean.storagePath || '';
      }
      if (!clean.fileName && clean.pageCount) clean.fileName = '첨부 ' + clean.pageCount + '장';
      clean.storageMode = (clean.storagePath || clean.pages.some(function(page){ return !!page.storagePath; }))
        ? 'supabase-storage-signed-v523'
        : (clean.storageMode || 'metadata-only');
      return clean;
    }

    function stripItemDataUrlsForServerStorage(item) {
      const out = JSON.parse(JSON.stringify(item || {}));
      out.docs = {};
      Object.keys((item && item.docs) || {}).forEach(function(key) {
        out.docs[key] = stripDocDataUrlsForServerStorage(item.docs[key]);
      });
      out.storageMode = 'supabase-storage-v328';
      out.updatedAt = out.updatedAt || new Date().toISOString();
      return out;
    }

    async function uploadEquipmentItemDocsToSupabaseStorage(item, onProgress) {
      const out = JSON.parse(JSON.stringify(item || {}));
      out.docs = out.docs || {};
      let uploadCount = 0;
      let verifiedCount = 0;
      let failCount = 0;
      const failedDocs = [];
      const failureReasons = [];
      const tasks = [];
      const docEntries = Object.entries(out.docs || {}).filter(function(entry){ return docLooksAttached(entry[1]); });

      docEntries.forEach(function(entry) {
        const docKey = entry[0];
        const doc = entry[1] && typeof entry[1] === 'object' ? entry[1] : {};
        const pages = Array.isArray(doc.pages) && doc.pages.length ? doc.pages : (doc.fileName ? [{
          id:'legacy_' + docKey + '_1',
          fileName:doc.fileName || '첨부파일',
          previewDataUrl:doc.previewDataUrl || doc.editDataUrl || doc.originalDataUrl || doc.correctedDataUrl || doc.fileDataUrl || doc.dataUrl || doc.fileObjectUrl || doc.blobUrl || '',
          editDataUrl:doc.editDataUrl || doc.previewDataUrl || '',
          storageBucket:doc.storageBucket || doc.storage_bucket || '',
          storagePath:doc.storagePath || doc.storage_path || ''
        }] : []);
        doc.pages = pages;
        out.docs[docKey] = doc;
        if (!pages.length) {
          failCount++;
          failedDocs.push((doc.groupTitle ? doc.groupTitle + ' - ' : '') + (doc.title || doc.fileName || docKey));
          return;
        }
        pages.forEach(function(page, pageIndex) {
          const label = (doc.groupTitle ? doc.groupTitle + ' - ' : '') + (doc.title || doc.fileName || docKey) + (pages.length > 1 ? ' ' + (pageIndex + 1) + '페이지' : '');
          tasks.push({ docKey:docKey, doc:doc, pages:pages, page:page, pageIndex:pageIndex, label:label, result:null });
        });
      });

      const totalPages = tasks.length;
      if (!totalPages) throw new Error('업로드할 첨부서류가 없습니다. 서류를 다시 첨부해주세요.');
      let completedPages = 0;
      if (typeof onProgress === 'function') onProgress(0, totalPages, '업로드 준비');

      // 휴대폰 메모리와 속도의 균형을 위해 최대 3개를 동시에 저장합니다.
      await runStorageTasksV517(tasks, 3, async function(task) {
        try {
          const result = await uploadSingleDocPageToSupabaseStorage(out, task.docKey, task.doc, task.page, task.pageIndex);
          task.result = result;
          if (result && result.ok && result.path) {
            task.pages[task.pageIndex] = applyStorageUploadResultToPage(task.page, result);
            if (result.uploaded) uploadCount++;
          } else {
            failCount++;
            failedDocs.push(task.label);
            const reason = result && result.error ? (result.error.message || result.error.error_description || result.error) : 'Storage 업로드 실패';
            failureReasons.push(String(reason || 'Storage 업로드 실패'));
          }
        } catch (e) {
          console.warn('서류 Storage 업로드 실패:', task.docKey, e);
          failCount++;
          failedDocs.push(task.label);
          failureReasons.push(String(e && e.message ? e.message : e || 'Storage 업로드 예외'));
        } finally {
          completedPages++;
          if (typeof onProgress === 'function') onProgress(completedPages, totalPages, task.label + ' 저장 완료');
        }
      });

      // 업로드가 끝난 뒤 실제 객체 확인을 병렬로 한 번만 수행합니다.
      const verifyTasks = tasks.filter(function(task) { return task.result && task.result.ok && task.result.path; });
      if (typeof onProgress === 'function') onProgress(totalPages, totalPages, '서버 확인 중');
      await runStorageTasksV517(verifyTasks, 4, async function(task) {
        const result = task.result;
        if (result.verified === true && result.needsVerify === false) {
          verifiedCount++;
          return;
        }
        const verifyResult = await verifyStorageObjectV517(window.SitePassSupabaseApi, result.bucket, result.path);
        if (verifyResult && verifyResult.exists) {
          result.verified = true;
          verifiedCount++;
          return;
        }
        failCount++;
        failedDocs.push(task.label);
        const reason = verifyResult && verifyResult.error ? (verifyResult.error.message || verifyResult.error) : '업로드 후 Storage 파일 확인 실패';
        failureReasons.push(String(reason || '업로드 후 Storage 파일 확인 실패'));
      });

      // 각 서류의 대표 미리보기 주소를 첫 번째 정상 저장 페이지로 통일합니다.
      docEntries.forEach(function(entry) {
        const docKey = entry[0];
        const doc = out.docs[docKey] && typeof out.docs[docKey] === 'object' ? out.docs[docKey] : {};
        const pages = Array.isArray(doc.pages) ? doc.pages : [];
        const firstStoredPage = pages.find(function(page){ return !!getStoredAttachmentPath(page); }) || null;
        const firstUrl = firstStoredPage ? getStoredAttachmentUrl(firstStoredPage) : '';
        if (firstStoredPage) {
          doc.previewDataUrl = firstUrl;
          doc.editDataUrl = firstUrl;
          doc.fileUrl = firstUrl;
          doc.downloadUrl = firstUrl;
          doc.storagePublicUrl = '';
          doc.publicUrl = '';
          doc.signedUrl = firstUrl || '';
          doc.storageAccessUrl = firstUrl || '';
          doc.storageBucket = firstStoredPage.storageBucket || getSitePassStorageBucketName();
          doc.storagePath = firstStoredPage.storagePath || '';
          doc.originalDataUrl = '';
          doc.correctedDataUrl = '';
          doc.storageMode = 'supabase-storage';
        }
        out.docs[docKey] = doc;
      });

      out.storageMode = 'supabase-storage-v517';
      out.storageUploadedAt = new Date().toISOString();
      out.storageUploadCount = uploadCount;
      out.storageVerifiedCount = verifiedCount;
      out.storageExpectedCount = totalPages;
      out.storageUploadFailCount = failCount;
      if (failCount > 0 || verifiedCount !== totalPages) {
        const unique = Array.from(new Set(failedDocs)).slice(0, 12);
        const uniqueReasons = Array.from(new Set(failureReasons)).slice(0, 3);
        const policyError = uniqueReasons.some(function(reason) {
          return /row-level security|\brls\b|permission denied|unauthorized|not authorized/i.test(String(reason || ''));
        });
        const errorMessage = policyError
          ? `서류 저장 권한을 확인하지 못했습니다.\n\n첨부한 서류는 그대로 유지됩니다. Supabase Storage 정책 SQL을 적용한 뒤 등록완료를 다시 눌러주세요.${uniqueReasons.length ? '\n\n서버 응답:\n' + uniqueReasons.join('\n') : ''}`
          : `서류 ${totalPages}개 중 ${verifiedCount}개만 서버에서 확인되었습니다.\n\n다시 첨부가 필요한 서류:\n${unique.join('\n') || '확인 필요'}${uniqueReasons.length ? '\n\n서버 응답:\n' + uniqueReasons.join('\n') : ''}`;
        const error = new Error(errorMessage);
        error.failedDocs = unique;
        error.storageItem = out;
        error.storagePolicyError = policyError;
        throw error;
      }
      return out;
    }

    async function uploadAndPersistEquipmentItemDocsInBackground(item, reason, onProgress) {
      try {
        // STEP90 R1C: Storage 업로드보다 먼저 서버 소유권/preflight를 통과해야 합니다.
        // preflight 실패 시 Storage 객체를 만들지 않고 fail-closed 합니다.
        const preflight = await prepareEquipmentItemSaveToSupabaseV732R1C(item);
        const preparedItem = preflight && preflight.item ? preflight.item : item;
        const storageItem = await uploadEquipmentItemDocsToSupabaseStorage(preparedItem, onProgress);
        const serverItem = stripItemDataUrlsForServerStorage(storageItem);
        let persistResult = null;
        try { persistResult = await saveEquipmentItemToSupabase(serverItem, reason || 'storage_background'); } catch (e) { console.warn('Storage 업로드 후 서버저장 실패:', e); persistResult = { ok:false, error:e }; }
        if (!persistResult || !persistResult.ok) {
          markSitePassEquipmentUnsyncedV476(serverItem, 'storage_persist_retry');
          return { ok:false, item:serverItem, error:(persistResult && persistResult.error) || '서버 저장 실패' };
        }
        clearSitePassEquipmentUnsyncedV476(serverItem.code);
        serverItem.sitePassServerSyncPending = false;
        try {
          const current = getImmediateRegistrationCompletionItems(serverItem);
          const merged = current.map(function(x) { return String(x.code || '') === String(serverItem.code || '') ? serverItem : x; });
          setItemsForImmediateRegistrationCompletion(merged);
          rememberRuntimeEquipmentItems(merged);
        } catch (e) { console.warn('Storage 업로드 후 로컬 보관함 갱신 실패:', e); }
        sitePassEquipmentSyncMessage = '서류파일 서버저장 완료: ' + (serverItem.storageUploadCount || 0) + '개 업로드';
        return { ok:true, item:serverItem };
      } catch (e) {
        console.warn('서류파일 서버저장 백그라운드 처리 실패:', e);
        sitePassEquipmentSyncMessage = '서류파일 서버저장 확인 필요: ' + (e?.message || e);
        return { ok:false, error:e };
      }
    }

    function makeTinyDocForStorage(doc) {
      doc = (doc && typeof doc === 'object') ? doc : {};
      const count = Array.isArray(doc.pages) ? doc.pages.length : Number(doc.pageCount || 0);
      const tiny = {};
      [
        'key','title','groupKey','groupTitle','required','expiry','expireDate','educationDate','dateMode','dateLabel','fileName',
        'workerUid','workerIndex','workerType','workerLabel','workerPhone','workerTask',
        'driverPhone','personPhone','authPhone','authPersonName','authBirth6','authGenderDigit',
        'authCarrier','authVerified','authVerifiedAt','authSubjectId','authVerificationId','identityStatus',
        'juminMasked','authJuminMasked'
      ].forEach(function(key) {
        if (doc[key] !== undefined && doc[key] !== null && doc[key] !== '') tiny[key] = doc[key];
      });
      tiny.pageCount = count;
      const sourcePages = Array.isArray(doc.pages) ? doc.pages : [];
      const firstStoredPage = sourcePages.find(function(page){ return !!getStoredAttachmentPath(page); }) || (getStoredAttachmentPath(doc) ? doc : null);
      tiny.pages = firstStoredPage ? [{
        fileName: firstStoredPage.fileName || doc.fileName || '첨부파일',
        storageBucket: getStoredAttachmentBucket(firstStoredPage),
        storagePath: getStoredAttachmentPath(firstStoredPage)
      }] : [];
      tiny.storageBucket = firstStoredPage ? getStoredAttachmentBucket(firstStoredPage) : '';
      tiny.storagePath = firstStoredPage ? getStoredAttachmentPath(firstStoredPage) : '';
      tiny.previewDataUrl = '';
      tiny.editDataUrl = '';
      tiny.originalDataUrl = '';
      tiny.correctedDataUrl = '';
      tiny.previewChoice = firstStoredPage ? 'storage' : '';
      if (firstStoredPage) tiny.storageMode = doc.storageMode || 'supabase-storage-signed-v523';
      tiny.fileName = docLooksAttached(doc)
        ? (tiny.fileName || (count ? ('첨부 ' + count + '장') : '첨부파일'))
        : '';
      tiny.storageNote = '브라우저 저장공간 부족으로 사진 미리보기는 저장하지 않고 서류명/만료일/QR정보만 저장됨';
      return tiny;
    }

    function makeStorageTinyItem(item) {
      item = (item && typeof item === 'object') ? item : {};
      const tiny = {};
      [
        'id','code','type','kind','category','equipmentNo','equipmentName','name','title','qrLink',
        'ownerMemberId','ownerSignupId','ownerProviderId','ownerName','ownerPhone','memberId','memberName','memberPhone',
        'createdAt','updatedAt','expiresAt','expireDate','shareExpiresAt','managerExpireAt','managerShareToken',
        'serviceStatus','paymentPlan','basicPlan','alertPlan','forwardPolicy','paymentStatus','paymentAmount','paymentMethod','paymentTier',
        'paidAt','trialEndsAt','status','isDeleted','deletedAt'
      ].forEach(function(key) {
        if (item[key] !== undefined && item[key] !== null && item[key] !== '') tiny[key] = item[key];
      });
      tiny.docs = {};
      Object.keys(item.docs || {}).forEach(function(key) {
        tiny.docs[key] = makeTinyDocForStorage(item.docs[key]);
      });
      const meta = item.bundleMeta && typeof item.bundleMeta === 'object' ? item.bundleMeta : {};
      tiny.bundleMeta = {};
      ['includedGroups','includedGroupNames','equipmentDocCount','driverDocCount','workerDocCount','workerPeopleCount','normalWorkerCount','specialWorkerCount'].forEach(function(key) {
        if (meta[key] !== undefined && meta[key] !== null && meta[key] !== '') tiny.bundleMeta[key] = meta[key];
      });
      if (Array.isArray(meta.workerPeople)) {
        tiny.bundleMeta.workerPeople = meta.workerPeople.map(function(p) {
          return { uid:p.uid || '', type:p.type || 'normal', phone:p.phone || '', task:p.task || '', name:p.name || '' };
        });
      }
      if (Array.isArray(item.workerPeople)) {
        tiny.workerPeople = item.workerPeople.map(function(p) {
          return { uid:p.uid || '', type:p.type || 'normal', phone:p.phone || '', task:p.task || '', name:p.name || '' };
        });
      }
      tiny.storageNote = '브라우저 저장공간 부족으로 이 기기에는 사진 없는 목록정보만 저장됨. QR/보관함 확인용으로 우선 보존됨';
      tiny.localPhotoPreviewStripped = true;
      return tiny;
    }

    function clearNonEssentialRegistrationStorageForSave() {
      // v23.7.520: 서버 보관함 캐시는 로그인 직후 전체 장비를 즉시 보여주는 목록 캐시이므로
      // 등록 저장공간 정리 과정에서 삭제하지 않습니다. 작성중 임시자료만 정리합니다.
      try { localStorage.removeItem(PENDING_REGISTRATION_KEY); } catch (e) {}
      try { sessionStorage.removeItem(PENDING_REGISTRATION_KEY); } catch (e) {}

      // STEP88 v730R3: 현재 회원의 scoped registration draft만 정리합니다.
      // 다른 회원 scoped draft와 소유자를 증명할 수 없는 legacy 공용 draft는 건드리지 않습니다.
      try {
        const currentDraftKeyV730R3 =
          window.sitePassGetRegistrationDraftStorageKeyV730R3 &&
          window.sitePassGetRegistrationDraftStorageKeyV730R3();
        if (currentDraftKeyV730R3) {
          localStorage.removeItem(currentDraftKeyV730R3);
        }
      } catch (e) {}
    }

    function clearLegacyEquipmentStorageForCompactSave() {
      // 오래된 버전의 사진 포함 저장값이 남아 있으면 현재 등록 1건도 저장하지 못할 수 있습니다.
      // 테스트 단계에서는 장비 원본 사진보다 QR/보관함 목록 저장이 우선이므로 구버전 장비 저장키만 비웁니다.
      [PREV_STORAGE_KEY, PREV_STORAGE_KEY_2, PREV_STORAGE_KEY_3, PREV_STORAGE_KEY_4, PREV_STORAGE_KEY_5, PREV_STORAGE_KEY_6, PREV_STORAGE_KEY_7, STORAGE_KEY].forEach(function(key) {
        try { if (key) localStorage.removeItem(key); } catch (e) {}
      });
      clearNonEssentialRegistrationStorageForSave();
    }

    function tryStoreCompactEquipmentList(list, limit, quiet) {
      const compact = (Array.isArray(list) ? list : []).slice(0, limit).map(makeStorageTinyItem);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
        return true;
      } catch (e) {
        if (!quiet) console.warn('장비 보관함 축약 저장 실패:', e && (e.name || e.message || e));
        return false;
      }
    }

    function getEssentialSitePassStorageKeysForSave() {
      const keys = [STORAGE_KEY, MEMBER_STORAGE_KEY, CURRENT_MEMBER_KEY, ADMIN_SESSION_KEY, ADMIN_SESSION_KEY + '_role', ADMIN_SESSION_KEY + '_id', ADMIN_SESSION_KEY + '_name', ADMIN_ROLE_MAP_KEY, PWA_AUTO_MEMBER_KEY, QUICK_AUTH_KEY, SELECTED_PAYMENT_PLAN_KEY];
      return new Set(keys.filter(Boolean).map(String));
    }

    function clearSitePassHeavyStorageForEmergencySave() {
      // v23.7.350: 현재 origin의 SitePass 구버전 사진/base64 캐시가 localStorage를 꽉 채우면
      // 새 QR/보관함 목록도 저장하지 못합니다. 로그인/회원정보는 보존하고 무거운 보조자료만 정리합니다.
      const keep = getEssentialSitePassStorageKeysForSave();
      const keys = [];
      try {
        for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
      } catch (e) {}
      keys.filter(Boolean).forEach(function(key) {
        const lower = String(key).toLowerCase();
        if (!lower.includes('sitepass')) return;
        if (keep.has(String(key))) return;
        try { localStorage.removeItem(key); } catch (e) {}
      });
      // v23.7.350: 기존 보관함 삭제 방지. 비상 저장에서도 현재 보관함 키는 지우지 않습니다.
    }

    function tryStoreEmergencyEquipmentList(list, limit) {
      const compact = (Array.isArray(list) ? list : []).slice(0, limit).map(makeStorageTinyItem);
      clearSitePassHeavyStorageForEmergencySave();
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
        return true;
      } catch (e) {
        console.warn('장비 보관함 비상 축약 저장 실패:', e);
        return false;
      }
    }

    function setItemsWithFallback(items) {
      const list = Array.isArray(items) ? items : [];
      rememberRuntimeEquipmentItems(list);
      if (setItems(list)) return { ok:true, mode:'full' };
      clearNonEssentialRegistrationStorageForSave();
      const lightItems = list.map(makeStorageLightItem);
      if (setItems(lightItems)) return { ok:true, mode:'light' };
      clearNonEssentialRegistrationStorageForSave();
      const tinyItems = list.map(makeStorageTinyItem);
      if (setItems(tinyItems)) return { ok:true, mode:'tiny' };
      clearLegacyEquipmentStorageForCompactSave();
      if (tryStoreCompactEquipmentList(list, 50, true)) return { ok:true, mode:'compact50' };
      if (tryStoreCompactEquipmentList(list, 10, true)) return { ok:true, mode:'compact10' };
      if (tryStoreCompactEquipmentList(list, 1, false)) return { ok:true, mode:'compact1' };
      // v23.7.350: 즉시 등록 경로에서는 기존 보관함 보호가 우선입니다.
      // 저장공간이 부족해도 기존 STORAGE_KEY/PREV_STORAGE_KEY를 지우지 않고 현재 화면 메모리 표시로 둡니다.
      return { ok:false, mode:'memory_preserve_existing' };
    }


    function getFastCompletionExistingItems(newCode) {
      // v23.7.350: 추가등록 완료 직후 화면 이동이 막히지 않도록 기존 항목 병합은 가볍게만 처리합니다.
      // 서버캐시 전체 읽기는 과거 사진/base64가 크면 등록완료 버튼을 붙잡을 수 있어 즉시 경로에서는 제외합니다.
      const code = String(newCode || '');
      const sources = [];
      try { sources.push(readLocalJsonArray(STORAGE_KEY).slice(0, 30)); } catch (e) {}
      try { sources.push((Array.isArray(runtimeEquipmentItems) ? runtimeEquipmentItems : []).slice(0, 30)); } catch (e) {}
      const merged = [];
      sources.forEach(function(list) {
        filterCurrentMemberEquipmentStorageScope(Array.isArray(list) ? list : []).forEach(function(x) {
          if (!x || !x.code) return;
          if (String(x.code || '') === code) return;
          // v23.7.350: 추가등록 직후 기존 보관함이 사라져 보이지 않도록
          // 기존 항목은 사진 데이터가 축약되어 있어도 보존합니다.
          merged.push(x);
        });
      });
      const map = new Map();
      merged.forEach(function(x) {
        const key = String(x.code || '');
        if (!key || map.has(key)) return;
        map.set(key, x);
      });
      return Array.from(map.values()).sort(function(a,b){
        return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));
      }).slice(0, 30);
    }

    function getImmediateRegistrationCompletionItems(item) {
      const out = [];
      if (item && item.code) out.push(item);
      getFastCompletionExistingItems(item && item.code).forEach(function(x){ out.push(x); });
      const map = new Map();
      out.forEach(function(x) {
        if (!x || !x.code) return;
        const key = String(x.code || '');
        if (!map.has(key)) map.set(key, x);
      });
      return Array.from(map.values()).slice(0, 50);
    }

    function renderFastCompletionListItem() {
      const item = window.sitePassFastCompletionItem;
      const box = document.getElementById('equipmentList');
      if (!box || !item) return false;
      const title = document.getElementById('listScreenTitle');
      const bottomActions = document.getElementById('listScreenBottomActions');
      if (title) title.textContent = '보관함';
      if (bottomActions) {
        bottomActions.innerHTML = '';
      }
      function fastCardHtml(x, isNew) {
        const safeTitle = escapeHtml(getItemTitle(x));
        const included = escapeHtml(getIncludedGroupText(x));
        const expireText = escapeHtml(getManagerExpireText(getManagerExpireAt(x)));
        const code = escapeJs(x.code || '');
        const codeForValue = escapeHtml(x.code || '');
        return '<div class="list-item">' +
          '<div class="list-item-head"><strong>' + (isNew ? '<span class="badge">방금 등록</span> ' : '') + safeTitle + '</strong><label class="list-select-label"><input type="checkbox" data-list-share-check value="' + codeForValue + '" /> 선택</label></div>' +
          '<div class="small">포함서류: ' + included + '</div>' +
          '<div class="small">서비스상태: ' + escapeHtml(getServiceStatusText(x)) + '</div>' +
          '<div class="small">담당자 QR·링크 만료: ' + expireText + '</div>' +
          (isNew ? '<div class="small">등록 직후에는 새 등록건을 먼저 표시하고 기존 보관함 항목은 함께 보존합니다.</div>' : '') +
          '<div class="archive-card-actions">' +
            '<button class="ghost" onclick="window.SitePassEquipment.detail.open(\'' + code + '\')">상세보기</button>' +
            '<button class="primary" onclick="window.SitePassEquipment.update.start(\'' + code + '\')">수정/갱신</button>' +
            '<button class="ghost" onclick="openManagerPublicView(\'' + code + '\')">링크화면</button>' +
            '<button class="dangerBtn" onclick="deleteItem(\'' + code + '\')">삭제</button>' +
          '</div>' +
        '</div>';
      }
      let list = Array.isArray(window.sitePassFastCompletionItems) && window.sitePassFastCompletionItems.length
        ? window.sitePassFastCompletionItems
        : getImmediateRegistrationCompletionItems(item);
      const newCode = String(item.code || '');
      const map = new Map();
      list.forEach(function(x) { if (x && x.code && !map.has(String(x.code))) map.set(String(x.code), x); });
      if (!map.has(newCode)) map.set(newCode, item);
      list = Array.from(map.values());
      if (!(window.sitePassArchiveItemSnapshotV538 instanceof Map)) window.sitePassArchiveItemSnapshotV538 = new Map();
      list.forEach(function(x){ if (x && x.code) window.sitePassArchiveItemSnapshotV538.set(String(x.code), x); });
      list.sort(function(a,b) {
        if (String(a.code || '') === newCode) return -1;
        if (String(b.code || '') === newCode) return 1;
        return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));
      });
      box.innerHTML = '<div class="list-select-toolbar"><div class="small"><b>테스트 등록 완료</b><br>새 등록건을 먼저 표시하고, 기존 보관함 항목은 삭제하지 않고 함께 표시합니다. 서버 동기화는 뒤에서 처리됩니다.</div></div>' +
        list.slice(0, 10).map(function(x){ return fastCardHtml(x, String(x.code || '') === newCode); }).join('');
      return true;
    }
    window.sitePassRenderFastListAfterRegistration = renderFastCompletionListItem;

    function makeImmediateRegistrationSaveListWithPreview(list) {
      // v23.7.350: v321에서 속도 때문에 모든 항목을 tiny 저장하면서 QR/담당자 화면이
      // '첨부됨'만 표시되고 다운로드 사진 데이터가 없는 문제가 있었습니다.
      // 현재 등록 1건은 담당자용 미리보기 데이터(makeStorageLightItem)를 살리고,
      // 기존 보관함 항목은 tiny로 줄여 속도와 저장공간을 같이 지킵니다.
      const raw = Array.isArray(list) ? list.filter(Boolean) : [];
      if (!raw.length) return [];
      const first = makeStorageLightItem(raw[0]);
      const out = [first];
      raw.slice(1, 30).forEach(function(x) {
        try { out.push(makeStorageTinyItem(x)); }
        catch (e) { out.push(x); }
      });
      return out;
    }

    function makeImmediateRegistrationFirstPagePreviewList(list) {
      // v23.7.481 2차 저장: 현재 등록건 전체에서 첫 번째 사진 한 장만 로컬에 남깁니다.
      // 서버에는 원래 item의 모든 서류사진을 그대로 업로드하므로 로컬 용량 부족 때만 사용하는 안전망입니다.
      const raw = Array.isArray(list) ? list.filter(Boolean) : [];
      if (!raw.length) return [];
      const first = makeStorageLightItem(raw[0]);
      var keptOnePreview = false;
      Object.values(first.docs || {}).forEach(function(doc) {
        if (!keptOnePreview && doc && doc.previewDataUrl) {
          keptOnePreview = true;
          doc.storageNote = '저장공간 보호를 위해 현재 등록건의 첫 미리보기 한 장만 저장되었습니다.';
          return;
        }
        if (doc) {
          doc.previewDataUrl = '';
          doc.editDataUrl = '';
          doc.storageNote = '사진 원본은 서버 저장 중이며 이 기기에는 서류정보만 저장되었습니다.';
        }
      });
      first.localSinglePreviewFallbackV480 = true;
      const out = [first];
      raw.slice(1, 30).forEach(function(x) {
        try { out.push(makeStorageTinyItem(x)); }
        catch (e) { out.push(x); }
      });
      return out;
    }

    function tryStoreImmediateRegistrationPreviewList(list) {
      const saveList = makeImmediateRegistrationSaveListWithPreview(list);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(saveList));
        rememberRuntimeEquipmentItems(saveList);
        return { ok:true, mode:'preview' };
      } catch (e) {
        console.warn('브라우저 미리보기 저장공간 부족: 중복 제거 미리보기로 한 번 더 저장합니다.');
        return { ok:false, error:e };
      }
    }

    function tryStoreImmediateRegistrationFirstPagePreviewList(list) {
      const saveList = makeImmediateRegistrationFirstPagePreviewList(list);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(saveList));
        rememberRuntimeEquipmentItems(saveList);
        return { ok:true, mode:'preview_first_page' };
      } catch (e) {
        console.warn('브라우저 미리보기 저장공간 부족: 사진 없는 목록정보로 안전 저장합니다.');
        return { ok:false, error:e };
      }
    }

    function setItemsForImmediateRegistrationCompletion(items) {
      // v23.7.350: 등록완료 속도는 유지하되, 현재 등록건의 사진 미리보기 데이터는 QR/담당자 화면에 남깁니다.
      // 기존 보관함 사진까지 모두 병합하지 않고, 현재 등록건 preview + 기존 항목 tiny 방식으로 저장합니다.
      const list = Array.isArray(items) ? items : [];
      rememberRuntimeEquipmentItems(list);
      try { clearNonEssentialRegistrationStorageForSave(); } catch (e) {}
      const previewResult = tryStoreImmediateRegistrationPreviewList(list);
      if (previewResult.ok) return previewResult;
      const firstPageResult = tryStoreImmediateRegistrationFirstPagePreviewList(list);
      if (firstPageResult.ok) return firstPageResult;
      if (tryStoreCompactEquipmentList(list, 50, true)) return { ok:true, mode:'compact50' };
      if (tryStoreCompactEquipmentList(list, 10, true)) return { ok:true, mode:'compact10' };
      if (tryStoreCompactEquipmentList(list, 1, false)) return { ok:true, mode:'compact1' };
      // v23.7.350: 즉시 등록 경로에서는 기존 보관함 보호가 우선입니다.
      // 저장공간이 부족해도 기존 STORAGE_KEY/PREV_STORAGE_KEY를 지우지 않고 현재 화면 메모리 표시로 둡니다.
      return { ok:false, mode:'memory_preserve_existing' };
    }

    function showListScreenImmediatelyForRegistration(item) {
      try {
        window.sitePassFastCompletingRegistration = true;
        window.sitePassFastCompletionItem = makeStorageLightItem(item);
        document.body.classList.remove('sitepass-booting');
        document.body.classList.remove('manager-view-mode');
        document.querySelectorAll('.screen').forEach(function(screen){ screen.classList.add('hidden'); });
        const target = document.getElementById('listScreen');
        if (target) target.classList.remove('hidden');
        if (typeof window.sitePassRenderFastListAfterRegistration === 'function') {
          window.sitePassRenderFastListAfterRegistration();
        }
        try {
          if (window.history && window.history.replaceState) {
            window.history.replaceState({ sitepassScreen:'listScreen' }, document.title || 'SitePass', window.location.pathname + window.location.search);
          }
        } catch (e) {}
        try { window.scrollTo({ top:0, behavior:'auto' }); } catch (e) {}
        setTimeout(function(){ window.sitePassFastCompletingRegistration = false; }, 1500);
        return true;
      } catch (e) {
        console.warn('즉시 보관함 화면 표시 실패:', e);
        return false;
      }
    }

    async function removeStep103LegacyObjectsV792(objects) {
      const rows = Array.isArray(objects) ? objects : [];
      if (!rows.length) return { ok:true, removed:0 };

      const api = window.SitePassSupabaseApi;
      const client =
        api && typeof api.getClient === 'function'
          ? api.getClient()
          : null;

      if (
        !client ||
        !client.storage ||
        typeof client.storage.from !== 'function'
      ) {
        return {
          ok:false,
          removed:0,
          error:'STEP103 legacy cleanup client 없음'
        };
      }

      const byBucket = {};

      rows.forEach(function(row) {
        const bucket = String(row && row.bucket || '').trim();
        const path = String(row && row.path || '')
          .replace(/^\/+/, '')
          .trim();

        if (!bucket || !path) return;

        if (!byBucket[bucket]) byBucket[bucket] = [];

        if (!byBucket[bucket].includes(path)) {
          byBucket[bucket].push(path);
        }
      });

      let removedCount = 0;

      try {
        for (const bucket of Object.keys(byBucket)) {
          const paths = byBucket[bucket];

          const result =
            await client.storage
              .from(bucket)
              .remove(paths);

          if (result && result.error) {
            throw result.error;
          }

          removedCount += paths.length;
        }

        return {
          ok:true,
          removed:removedCount
        };

      } catch (error) {
        return {
          ok:false,
          removed:removedCount,
          error:
            error &&
            (
              error.message ||
              error.error_description ||
              String(error)
            )
        };
      }
    }
    async function completeTestRegistrationInstantly(item, paymentTier) {
      if (sitePassRegistrationCompletionBusy) return false;
      sitePassRegistrationCompletionBusy = true;
      item = (item && typeof item === 'object') ? item : {};
      const pendingV730 = typeof getPendingRegistration === 'function' ? getPendingRegistration() : null;
      const localDraftV730 = typeof getRegistrationDraft === 'function' ? getRegistrationDraft() : null;
      const completionDraftIdV730 = String(
        pendingV730 && pendingV730.serverRegistrationDraftIdV730
        || localDraftV730 && localDraftV730.serverRegistrationDraftIdV730
        || ''
      ).trim();
      setSitePassRegistrationUploadBusyV515(true, '서류 저장중');

      let step103PreparedRecordsV792 = [];
      let step103LegacyNewObjectsV792 = [];

      try {
        try { saveRegistrationDraftNow(); } catch (e) {}
        const validation = validateRegistrationItemHasDownloadableDocs(item);
        if (!validation.ok) throw new Error(validation.message || '서류 사진 데이터가 없어 등록을 중단합니다.');

        const now = new Date();
        const nowIso = now.toISOString();
        const info = { key:'test-free', label:'테스트 무료등록', price:'결제없음', days:60, serviceStatus:'실사용베타', planText:'테스트 무료등록 · 결제없음', additional: paymentTier === 'additional' };
        const equipmentRegister = getEquipmentRegisterModule ? getEquipmentRegisterModule() : {};
        let paidItem = equipmentRegister && equipmentRegister.buildPaidRegistrationItem
          ? equipmentRegister.buildPaidRegistrationItem({
              item, info, nowIso,
              trialEndsAt:addDaysIso(nowIso, info.days),
              managerExpireAt:new Date(getSevenDaysFromNowMs()).toISOString(),
              managerShareToken:makeManagerShareToken(),
              paymentTier:paymentTier || 'first'
            })
          : {
              ...item, serviceStatus:info.serviceStatus, paymentPlan:info.key, basicPlan:info.planText, paidAt:nowIso,
              trialEndsAt:addDaysIso(nowIso, info.days), managerExpireAt:new Date(getSevenDaysFromNowMs()).toISOString(),
              managerShareToken:makeManagerShareToken(), paymentStatus:'등록결제완료', paymentAmount:info.price,
              paymentMethod:'등록 결제 테스트 처리', paymentTier:paymentTier || 'first', updatedAt:nowIso
            };
        if (!equipmentRegister.buildPaidRegistrationItem && paidItem.bundleMeta) paidItem.bundleMeta.paymentText = info.planText + ' 결제완료';
        paidItem = applyCurrentMemberOwnerForEquipmentSync(paidItem, true);

        const documentUpload =
          window.SitePassDocument &&
          window.SitePassDocument.upload;

        if (
          !documentUpload ||
          typeof documentUpload.prepareNewRegistrationEquipmentDocumentsV792 !== 'function' ||
          typeof documentUpload.cleanupNewRegistrationEquipmentDocumentsV792 !== 'function' ||
          typeof documentUpload.isEquipmentDocumentKeyV792 !== 'function'
        ) {
          throw new Error(
            '[SitePass Step103] canonical draft upload API unavailable'
          );
        }

        // STEP90의 기존 서버 소유권 preflight는 그대로 유지합니다.
        const preflight =
          await prepareEquipmentItemSaveToSupabaseV732R1C(
            paidItem
          );

        const preparedItem =
          preflight && preflight.item
            ? preflight.item
            : paidItem;

        // 장비서류 8종만 canonical document/version/file/path를 서버에서 발급.
        // 여기서는 VERIFY를 호출하지 않습니다.
        const canonical =
          await documentUpload.prepareNewRegistrationEquipmentDocumentsV792(
            preparedItem,
            updateSitePassRegistrationUploadProgressV515
          );

        if (!canonical || !canonical.ok || !canonical.item) {
          const detail =
            canonical && canonical.error
              ? (
                  canonical.error.message ||
                  canonical.error
                )
              : 'STEP103 canonical 장비서류 업로드 실패';

          throw new Error(String(detail));
        }

        step103PreparedRecordsV792 =
          Array.isArray(canonical.preparedRecords)
            ? canonical.preparedRecords
            : [];

        let step103Item = canonical.item;

        // 기사/근로자 등 비장비서류는 기존 정상 legacy 업로드를 그대로 사용.
        const legacyInput =
          JSON.parse(
            JSON.stringify(step103Item || {})
          );

        legacyInput.docs = {};

        Object.keys(
          (step103Item && step103Item.docs) || {}
        ).forEach(function(key) {
          if (
            !documentUpload.isEquipmentDocumentKeyV792(key)
          ) {
            legacyInput.docs[key] =
              step103Item.docs[key];
          }
        });

        if (Object.keys(legacyInput.docs).length) {
          const legacyBefore =
            JSON.parse(
              JSON.stringify(legacyInput.docs)
            );

          const legacyUploaded =
            await uploadEquipmentItemDocsToSupabaseStorage(
              legacyInput,
              updateSitePassRegistrationUploadProgressV515
            );

          Object.keys(
            (legacyUploaded && legacyUploaded.docs) || {}
          ).forEach(function(key) {
            const beforeDoc =
              legacyBefore[key] || {};

            const afterDoc =
              legacyUploaded.docs[key] || {};

            const beforePages =
              Array.isArray(beforeDoc.pages)
                ? beforeDoc.pages
                : [];

            const afterPages =
              Array.isArray(afterDoc.pages)
                ? afterDoc.pages
                : [];

            afterPages.forEach(function(page, index) {
              const beforePage =
                beforePages[index] || {};

              const beforePath =
                getStoredAttachmentPath(beforePage) ||
                (
                  index === 0
                    ? getStoredAttachmentPath(beforeDoc)
                    : ''
                );

              const afterPath =
                getStoredAttachmentPath(page) ||
                (
                  index === 0
                    ? getStoredAttachmentPath(afterDoc)
                    : ''
                );

              if (!beforePath && afterPath) {
                step103LegacyNewObjectsV792.push({
                  bucket:
                    getStoredAttachmentBucket(
                      page && getStoredAttachmentPath(page)
                        ? page
                        : afterDoc
                    ),
                  path:afterPath
                });
              }
            });

            step103Item.docs[key] = afterDoc;
          });
        }

        // 서버 item_json 저장용으로 URL/data/blob 제거.
        const serverItem =
          stripItemDataUrlsForServerStorage(
            step103Item
          );

        // 브라우저 cache에서도 draft로 명시하여 active-list guard가 확실히 적용되게 함.
        serverItem.lifecycleStatus = 'draft';
        serverItem.lifecycle_status = 'draft';
        serverItem.storageMode =
          'supabase-storage-step103-pending-v792';

        serverItem.storageUploadedAt =
          new Date().toISOString();

        const persistResult =
          await saveEquipmentItemToSupabase(
            serverItem,
            'step103_draft_document_upload_pending_v792'
          );

        if (!persistResult || persistResult.ok !== true) {
          const persistError =
            persistResult && persistResult.error
              ? (
                  persistResult.error.message ||
                  persistResult.error
                )
              : 'STEP103 draft item_json 저장 실패';

          throw new Error(
            String(persistError)
          );
        }

        let persistedData =
          persistResult.data;

        if (typeof persistedData === 'string') {
          try {
            persistedData =
              JSON.parse(persistedData);
          } catch (parseError) {}
        }

        const persistedLifecycle =
          String(
            persistedData &&
            (
              persistedData.lifecycleStatus ||
              persistedData.lifecycle_status
            ) ||
            ''
          ).trim().toLowerCase();

        if (persistedLifecycle !== 'draft') {
          throw new Error(
            'STEP103 저장 후 equipment lifecycle이 draft가 아닙니다: ' +
            (persistedLifecycle || '확인불가')
          );
        }

        // 같은 화면에서 즉시 중복 클릭하는 경우 prepared pending 정보를 재사용할 수 있게
        // 현재 pending item 객체만 서버 저장상태로 갱신합니다.
        try {
          item.docs =
            JSON.parse(
              JSON.stringify(serverItem.docs || {})
            );

          item.equipmentId =
            serverItem.equipmentId ||
            serverItem.equipment_id ||
            item.equipmentId ||
            '';

          item.equipment_id =
            item.equipmentId;

          item.lifecycleStatus = 'draft';
          item.lifecycle_status = 'draft';
          item.storageMode =
            'supabase-storage-step103-pending-v792';
        } catch (stateError) {}

        sitePassEquipmentSyncMessage =
          'STEP103 서류 업로드 완료 · 서버 검증 대기';

        alert(
          '서류 업로드가 완료되었습니다.\n\n' +
          '장비는 아직 등록완료가 아니며 draft 상태입니다.\n' +
          '파일검증·필수서류 확인·active 전환은 다음 STEP104에서 진행합니다.'
        );

        // STEP103에서는 completed tracker/active 목록 이동을 하지 않습니다.
        return false;
      } catch (e) {
        console.error('STEP103 draft document upload failed:', e);

        let canonicalCleanup = null;
        let legacyCleanup = null;

        try {
          if (
            step103PreparedRecordsV792.length &&
            window.SitePassDocument &&
            window.SitePassDocument.upload &&
            typeof window.SitePassDocument.upload.cleanupNewRegistrationEquipmentDocumentsV792 === 'function'
          ) {
            canonicalCleanup =
              await window.SitePassDocument.upload
                .cleanupNewRegistrationEquipmentDocumentsV792(
                  step103PreparedRecordsV792
                );
          }
        } catch (cleanupError) {
          canonicalCleanup = {
            ok:false,
            error:
              cleanupError &&
              (
                cleanupError.message ||
                String(cleanupError)
              )
          };
        }

        try {
          if (step103LegacyNewObjectsV792.length) {
            legacyCleanup =
              await removeStep103LegacyObjectsV792(
                step103LegacyNewObjectsV792
              );
          }
        } catch (legacyCleanupError) {
          legacyCleanup = {
            ok:false,
            error:
              legacyCleanupError &&
              (
                legacyCleanupError.message ||
                String(legacyCleanupError)
              )
          };
        }

        try { saveRegistrationDraftNow(); }
        catch (draftError) {}

        const message =
          e && e.message
            ? e.message
            : String(e || '알 수 없는 오류');

        const cleanupProblem =
          (
            canonicalCleanup &&
            canonicalCleanup.ok === false
          ) ||
          (
            legacyCleanup &&
            legacyCleanup.ok === false
          );

        alert(
          '등록완료로 처리하지 않았습니다.\n\n' +
          message +
          '\n\n장비는 draft 상태로 유지됩니다.' +
          (
            cleanupProblem
              ? '\n\n※ 실패 정리 중 확인이 필요한 항목이 있습니다. 새 등록을 반복하기 전에 진단이 필요합니다.'
              : '\n\n업로드 실패분 정리를 수행했습니다. 작성내용은 유지됩니다.'
          )
        );

        return false;
      } finally {
        setSitePassRegistrationUploadBusyV515(false);
        sitePassRegistrationCompletionBusy = false;
      }
    }
    // ========================================================
    // SITEPASS_OPERATIONAL_TEST_FRONTEND_V1
    //
    // 권한의 최종 근거는 항상 서버 capability RPC이다.
    // login_id 문자열을 권한판정에 사용하지 않는다.
    // 기존 test-free/일반 결제 함수는 수정하지 않는다.
    // ========================================================

    async function sitePassGetCurrentOperationalTestCapabilityV1() {
      const api = window.SitePassSupabaseApi;

      if (!api || typeof api.rpc !== 'function') {
        console.warn(
          '[SitePass Operational] capability RPC 연결 없음'
        );
        return false;
      }

      try {
        const result =
          await api.rpc(
            'sitepass_get_current_operational_test_capability_v1',
            {}
          );

        if (result && result.error) {
          console.warn(
            '[SitePass Operational] capability 확인 실패:',
            result.error
          );
          return false;
        }

        let data = result ? result.data : null;

        if (typeof data === 'string') {
          try {
            data = JSON.parse(data);
          } catch (e) {}
        }

        if (!data || data.ok !== true) {
          return false;
        }

        return data.operationalTestEquipmentV1 === true;

      } catch (error) {
        console.warn(
          '[SitePass Operational] capability 확인 예외:',
          error
        );
        return false;
      }
    }


    function sitePassClearOperationalPaymentFieldsV1(item) {
      item =
        item && typeof item === 'object'
          ? item
          : {};

      [
        'paymentStatus',
        'payment_status',
        'paymentPlan',
        'payment_plan',
        'basicPlan',
        'basic_plan',
        'paidAt',
        'paid_at',
        'trialEndsAt',
        'trial_ends_at',
        'paymentAmount',
        'payment_amount',
        'paymentMethod',
        'payment_method'
      ].forEach(function(key) {
        try {
          delete item[key];
        } catch (e) {}
      });

      return item;
    }


    async function completeOperationalTestRegistrationV1(
      item,
      paymentTier,
      pending
    ) {
      if (sitePassRegistrationCompletionBusy) {
        return false;
      }

      sitePassRegistrationCompletionBusy = true;

      item =
        item && typeof item === 'object'
          ? item
          : {};

      pending =
        pending && typeof pending === 'object'
          ? pending
          : {};

      const completionDraftIdV730 =
        String(
          pending.serverRegistrationDraftIdV730 ||
          (
            typeof getRegistrationDraft === 'function' &&
            getRegistrationDraft() &&
            getRegistrationDraft().serverRegistrationDraftIdV730
          ) ||
          ''
        ).trim();

      setSitePassRegistrationUploadBusyV515(
        true,
        '특수 운영계정 서류 저장중'
      );

      let preparedRecords = [];
      let legacyNewObjects = [];

      /*
       * finalizer RPC를 시작한 뒤에는
       * 응답유실 여부를 알 수 없으므로 Storage를 자동삭제하지 않는다.
       * 이미 commit 됐을 가능성에 대비한 fail-closed 경계다.
       */
      let finalizerStarted = false;

      try {

        try {
          saveRegistrationDraftNow();
        } catch (e) {}


        const validation =
          validateRegistrationItemHasDownloadableDocs(item);

        if (!validation.ok) {
          throw new Error(
            validation.message ||
            '서류 사진 데이터가 없어 등록을 중단합니다.'
          );
        }


        const documentUpload =
          window.SitePassDocument &&
          window.SitePassDocument.upload;

        if (
          !documentUpload ||
          typeof documentUpload.prepareNewRegistrationEquipmentDocumentsV792
            !== 'function' ||
          typeof documentUpload.cleanupNewRegistrationEquipmentDocumentsV792
            !== 'function' ||
          typeof documentUpload.isEquipmentDocumentKeyV792
            !== 'function'
        ) {
          throw new Error(
            '[SitePass Operational] canonical document API unavailable'
          );
        }


        /*
         * 일반 결제값을 만들지 않는다.
         */
        let operationalItem =
          applyCurrentMemberOwnerForEquipmentSync(
            { ...item },
            true
          );

        operationalItem =
          sitePassClearOperationalPaymentFieldsV1(
            operationalItem
          );


        /*
         * 기존 STEP90 서버 소유권 preflight 그대로 재사용.
         */
        const preflight =
          await prepareEquipmentItemSaveToSupabaseV732R1C(
            operationalItem
          );

        const preparedItem =
          preflight && preflight.item
            ? preflight.item
            : operationalItem;


        let preflightData =
          preflight && preflight.data
            ? preflight.data
            : null;

        if (typeof preflightData === 'string') {
          try {
            preflightData =
              JSON.parse(preflightData);
          } catch (e) {}
        }


        const serverEquipmentId =
          String(
            preparedItem.equipmentId ||
            preparedItem.equipment_id ||
            (
              preflightData &&
              (
                preflightData.equipmentId ||
                preflightData.equipment_id
              )
            ) ||
            ''
          ).trim();


        if (!serverEquipmentId) {
          throw new Error(
            '[SitePass Operational] 서버 equipment_id 확인 실패'
          );
        }

        preparedItem.equipmentId =
          serverEquipmentId;

        preparedItem.equipment_id =
          serverEquipmentId;


        /*
         * 기존 STEP103 canonical 장비문서 업로드 그대로 재사용.
         */
        const canonical =
          await documentUpload
            .prepareNewRegistrationEquipmentDocumentsV792(
              preparedItem,
              updateSitePassRegistrationUploadProgressV515
            );


        if (
          !canonical ||
          canonical.ok !== true ||
          !canonical.item
        ) {
          const detail =
            canonical && canonical.error
              ? (
                  canonical.error.message ||
                  canonical.error
                )
              : 'canonical 장비서류 업로드 실패';

          throw new Error(
            String(detail)
          );
        }


        preparedRecords =
          Array.isArray(canonical.preparedRecords)
            ? canonical.preparedRecords
            : [];


        let operationalServerItem =
          canonical.item;


        /*
         * 기사/근로자 등 비장비서류는 기존 정상 legacy 업로드를 그대로 사용.
         */
        const legacyInput =
          JSON.parse(
            JSON.stringify(
              operationalServerItem || {}
            )
          );

        legacyInput.docs = {};


        Object.keys(
          (
            operationalServerItem &&
            operationalServerItem.docs
          ) || {}
        ).forEach(function(key) {

          if (
            !documentUpload
              .isEquipmentDocumentKeyV792(key)
          ) {
            legacyInput.docs[key] =
              operationalServerItem.docs[key];
          }

        });


        if (
          Object.keys(legacyInput.docs).length
        ) {
          const legacyBefore =
            JSON.parse(
              JSON.stringify(
                legacyInput.docs
              )
            );

          const legacyUploaded =
            await uploadEquipmentItemDocsToSupabaseStorage(
              legacyInput,
              updateSitePassRegistrationUploadProgressV515
            );


          Object.keys(
            (
              legacyUploaded &&
              legacyUploaded.docs
            ) || {}
          ).forEach(function(key) {

            const beforeDoc =
              legacyBefore[key] || {};

            const afterDoc =
              legacyUploaded.docs[key] || {};

            const beforePages =
              Array.isArray(beforeDoc.pages)
                ? beforeDoc.pages
                : [];

            const afterPages =
              Array.isArray(afterDoc.pages)
                ? afterDoc.pages
                : [];


            afterPages.forEach(function(page, index) {

              const beforePage =
                beforePages[index] || {};

              const beforePath =
                getStoredAttachmentPath(beforePage) ||
                (
                  index === 0
                    ? getStoredAttachmentPath(beforeDoc)
                    : ''
                );

              const afterPath =
                getStoredAttachmentPath(page) ||
                (
                  index === 0
                    ? getStoredAttachmentPath(afterDoc)
                    : ''
                );

              if (!beforePath && afterPath) {
                legacyNewObjects.push({
                  bucket:
                    getStoredAttachmentBucket(
                      page &&
                      getStoredAttachmentPath(page)
                        ? page
                        : afterDoc
                    ),
                  path:afterPath
                });
              }

            });


            operationalServerItem.docs[key] =
              afterDoc;
          });
        }


        /*
         * item_json 저장 전 결제 관련 client 값 재제거.
         */
        let serverItem =
          stripItemDataUrlsForServerStorage(
            operationalServerItem
          );

        serverItem =
          sitePassClearOperationalPaymentFieldsV1(
            serverItem
          );

        serverItem.lifecycleStatus = 'draft';
        serverItem.lifecycle_status = 'draft';

        serverItem.storageMode =
          'supabase-storage-operational-test-pending-v1';

        serverItem.storageUploadedAt =
          new Date().toISOString();


        const persistResult =
          await saveEquipmentItemToSupabase(
            serverItem,
            'operational_test_registration_upload_pending_v1'
          );


        if (
          !persistResult ||
          persistResult.ok !== true
        ) {
          const persistError =
            persistResult &&
            persistResult.error
              ? (
                  persistResult.error.message ||
                  persistResult.error
                )
              : 'operational draft item 저장 실패';

          throw new Error(
            String(persistError)
          );
        }


        const versionIds =
          Array.from(
            new Set(
              preparedRecords
                .map(function(row) {
                  return String(
                    row &&
                    row.versionId ||
                    ''
                  ).trim();
                })
                .filter(Boolean)
            )
          );


        if (!versionIds.length) {
          throw new Error(
            '[SitePass Operational] canonical version_id 없음'
          );
        }


        const api =
          window.SitePassSupabaseApi;

        if (
          !api ||
          typeof api.rpc !== 'function'
        ) {
          throw new Error(
            '[SitePass Operational] Finalizer RPC 연결 없음'
          );
        }


        /*
         * 여기부터는 응답유실 시 commit 여부가 불명확할 수 있다.
         */
        finalizerStarted = true;


        const finalizerResult =
          await api.rpc(
            'sitepass_finalize_operational_test_registration_v1',
            {
              p_equipment_id:
                serverEquipmentId,

              p_version_ids:
                versionIds
            }
          );


        if (
          finalizerResult &&
          finalizerResult.error
        ) {
          throw finalizerResult.error;
        }


        let finalizerData =
          finalizerResult
            ? finalizerResult.data
            : null;


        if (
          typeof finalizerData === 'string'
        ) {
          try {
            finalizerData =
              JSON.parse(finalizerData);
          } catch (e) {}
        }


        if (
          !finalizerData ||
          finalizerData.ok !== true ||
          finalizerData.operationalEntitlement
            !== true
        ) {
          throw new Error(
            '[SitePass Operational] Finalizer 결과 확인 실패'
          );
        }


        /*
         * 서버 완료 후 tracker만 종료.
         * tracker 실패가 장비 완료상태를 되돌리지는 않는다.
         */
        if (
          completionDraftIdV730 &&
          typeof finishSitePassRegistrationDraftV791
            === 'function'
        ) {
          try {
            await finishSitePassRegistrationDraftV791(
              completionDraftIdV730,
              'completed'
            );
          } catch (trackerError) {
            console.warn(
              '[SitePass Operational] tracker 완료처리 확인 필요:',
              trackerError
            );
          }
        }


        try {
          clearPendingRegistration();
        } catch (e) {}

        try {
          clearRegistrationDraft();
        } catch (e) {}

        try {
          resetForm(false);
        } catch (e) {}


        /*
         * payment 상태를 client가 만들어 저장하지 않는다.
         * 서버 완료 row를 다시 읽어 화면에 반영한다.
         */
        if (
          typeof syncSupabaseMyEquipmentItems ===
          'function'
        ) {
          const syncResult =
            await syncSupabaseMyEquipmentItems(
              true,
              true
            );

          if (
            syncResult &&
            syncResult.ok === false
          ) {
            console.warn(
              '[SitePass Operational] 완료 후 보관함 동기화 확인 필요:',
              syncResult
            );
          }
        }


        try {
          updateHomeRegistrationButton();
        } catch (e) {}


        try {
          showScreen(
            'listScreen',
            { replace:true }
          );
        } catch (e) {
          console.warn(
            '[SitePass Operational] 보관함 이동 실패:',
            e
          );
        }


        alert(
          '특수 운영계정 장비등록이 완료되었습니다.\n\n' +
          '결제단계는 사용하지 않았습니다.\n' +
          '서버 문서검증과 등록완료가 정상 처리되었습니다.'
        );


        return true;


      } catch (error) {

        console.error(
          '[SitePass Operational] 등록완료 실패:',
          error
        );


        /*
         * Finalizer 호출 전 실패만 자동 cleanup.
         * Finalizer 호출 후에는 commit 여부가 불명확할 수 있으므로
         * 원본 Storage 자동삭제 금지.
         */
        if (!finalizerStarted) {

          try {
            if (
              preparedRecords.length &&
              window.SitePassDocument &&
              window.SitePassDocument.upload &&
              typeof window.SitePassDocument.upload
                .cleanupNewRegistrationEquipmentDocumentsV792
                === 'function'
            ) {
              await window.SitePassDocument.upload
                .cleanupNewRegistrationEquipmentDocumentsV792(
                  preparedRecords
                );
            }
          } catch (cleanupError) {
            console.warn(
              '[SitePass Operational] canonical cleanup 확인 필요:',
              cleanupError
            );
          }


          try {
            if (
              legacyNewObjects.length &&
              typeof removeStep103LegacyObjectsV792
                === 'function'
            ) {
              await removeStep103LegacyObjectsV792(
                legacyNewObjects
              );
            }
          } catch (legacyCleanupError) {
            console.warn(
              '[SitePass Operational] legacy cleanup 확인 필요:',
              legacyCleanupError
            );
          }
        }


        try {
          saveRegistrationDraftNow();
        } catch (e) {}


        const message =
          error &&
          (
            error.message ||
            error.error_description ||
            String(error)
          ) ||
          '알 수 없는 오류';


        alert(
          '특수 운영계정 등록완료에 실패했습니다.\n\n' +
          message +
          (
            finalizerStarted
              ? '\n\n※ 서버 완료 여부가 불명확할 수 있으므로 서류 원본을 자동삭제하지 않았습니다. 같은 등록을 다시 시도하면 서버가 완료상태를 재확인합니다.'
              : '\n\n작성내용은 유지됩니다.'
          )
        );


        return false;

      } finally {

        setSitePassRegistrationUploadBusyV515(
          false
        );

        sitePassRegistrationCompletionBusy =
          false;
      }
    }


    window.sitePassGetCurrentOperationalTestCapabilityV1 =
      sitePassGetCurrentOperationalTestCapabilityV1;

    window.completeOperationalTestRegistrationV1 =
      completeOperationalTestRegistrationV1;

    window.completeTestRegistrationInstantly = completeTestRegistrationInstantly;

    function getStorageFallbackNote(result) {
      if (!result || result.mode === 'full') return '';
      if (result.mode === 'preview') return String.fromCharCode(10) + String.fromCharCode(10) + '등록 속도를 위해 원본/보정본 비교데이터는 제외하고 QR/담당자용 사진 미리보기를 저장했습니다.';
      if (result.mode === 'preview_first_page') return String.fromCharCode(10) + String.fromCharCode(10) + '브라우저 저장공간 보호를 위해 각 서류의 첫 미리보기 중심으로 저장했습니다.';
      if (result.mode === 'light') return String.fromCharCode(10) + String.fromCharCode(10) + '용량을 줄이기 위해 원본/보정본 비교데이터는 제외하고 담당자용 사진 미리보기만 저장했습니다.';
      if (result.mode === 'tiny') return String.fromCharCode(10) + String.fromCharCode(10) + '브라우저 저장공간이 부족해서 이 기기에는 사진 없는 목록정보만 저장했습니다.';
      if (String(result.mode || '').indexOf('compact') === 0) return String.fromCharCode(10) + String.fromCharCode(10) + '브라우저 저장공간이 가득 차서 구버전 사진 캐시를 정리하고 QR/보관함 목록정보만 저장했습니다.';
      if (String(result.mode || '').indexOf('emergency') === 0) return String.fromCharCode(10) + String.fromCharCode(10) + '브라우저 저장공간이 가득 차서 로그인정보를 제외한 SitePass 임시/사진 캐시를 정리하고 QR/보관함 목록정보만 저장했습니다.';
      return String.fromCharCode(10) + String.fromCharCode(10) + '브라우저 저장공간이 가득 차서 이 기기 저장은 메모리로만 유지됩니다. 새로고침 전 보관함을 확인해주세요.';
    }

    // v23.7.72 - 담당자 화면보기/QR/상세/프린트 공통 조회 함수 복구
    // 이전 정리 과정에서 getItemByCode, getDocsByKeys가 빠져 담당자화면 보기 버튼이 멈추는 문제가 있었습니다.
    function getItemByCode(code) {
      const targetCode = String(code || '').trim();
      if (!targetCode) return null;
      try {
        const canonical = getSitePassCanonicalEquipmentItemV519(targetCode);
        if (canonical) return canonical;
      } catch (e) {}
      function matches(item) {
        if (!item || typeof item !== 'object') return false;
        const values = [
          item.code, item.share_code, item.shareCode, item.publicShareCode, item.managerShareCode,
          item.qrCode, item.qr_code, item.equipmentCode, item.equipment_code, item.id,
          item.item_json && item.item_json.code,
          item.payload && item.payload.code,
          item.item_data && item.item_data.code
        ];
        return values.some(function(value){ return String(value || '').trim() === targetCode; });
      }
      const found = getItems().find(matches);
      if (found) {
        if (!found.code) found.code = targetCode;
        return found;
      }
      try {
        const fast = [];
        if (window.sitePassFastCompletionItem) fast.push(window.sitePassFastCompletionItem);
        if (Array.isArray(window.sitePassFastCompletionItems)) fast.push.apply(fast, window.sitePassFastCompletionItems);
        fast.push.apply(fast, getSitePassUnsyncedEquipmentItemsV476());
        const fallback = fast.find(matches) || null;
        if (fallback && !fallback.code) fallback.code = targetCode;
        return fallback;
      } catch (e) { return null; }
    }

    function getDocsByKeys(item, keys) {
      const docs = getDisplayDocs(item);
      if (!Array.isArray(keys) || !keys.length) return docs;
      const keySet = new Set(keys.map(key => String(key || '')));
      return docs.filter(doc => keySet.has(String(doc?.key || '')));
    }

    function isEmbeddedPreviewDataV480(value) {
      return typeof value === 'string' && /^data:/i.test(value);
    }

    function clearEmbeddedImageCopiesV480(value, seen) {
      if (!value || typeof value !== 'object') return value;
      seen = seen || new WeakSet();
      if (seen.has(value)) return value;
      seen.add(value);
      if (Array.isArray(value)) {
        value.forEach(function(row){ clearEmbeddedImageCopiesV480(row, seen); });
        return value;
      }
      Object.keys(value).forEach(function(key){
        var current = value[key];
        if (isEmbeddedPreviewDataV480(current)) {
          value[key] = '';
          return;
        }
        if (current && typeof current === 'object') clearEmbeddedImageCopiesV480(current, seen);
      });
      return value;
    }

    function getFirstLocalOrStoredPreviewV480(doc) {
      doc = doc && typeof doc === 'object' ? doc : {};
      var pages = Array.isArray(doc.pages) ? doc.pages : [];
      var candidates = [];
      pages.forEach(function(page){
        if (!page || typeof page !== 'object') return;
        candidates.push(page.storagePublicUrl, page.publicUrl, page.fileUrl, page.downloadUrl,
          page.previewDataUrl, page.editDataUrl, page.correctedDataUrl, page.originalDataUrl, page.dataUrl, page.fileDataUrl);
      });
      candidates.push(doc.storagePublicUrl, doc.publicUrl, doc.fileUrl, doc.downloadUrl,
        doc.previewDataUrl, doc.editDataUrl, doc.correctedDataUrl, doc.originalDataUrl, doc.dataUrl, doc.fileDataUrl);
      return String(candidates.find(function(value){ return typeof value === 'string' && value.trim(); }) || '');
    }

    function makeStorageLightItem(item) {
      // v23.7.481: 같은 base64 미리보기가 doc.preview/edit/pages 등에 여러 번 복제되면
      // 사진 한 장도 localStorage에서는 여러 장 크기로 계산되어 QuotaExceededError가 발생했습니다.
      // 각 서류별 첫 미리보기 한 개만 doc.previewDataUrl에 남기고 나머지 중복 사본은 제거합니다.
      const source = item && typeof item === 'object' ? item : {};
      const light = JSON.parse(JSON.stringify(source));
      clearEmbeddedImageCopiesV480(light);
      light.docs = light.docs && typeof light.docs === 'object' ? light.docs : {};
      Object.keys(light.docs).forEach(function(docKey) {
        const sourceDoc = source.docs && source.docs[docKey] && typeof source.docs[docKey] === 'object' ? source.docs[docKey] : {};
        const doc = light.docs[docKey] && typeof light.docs[docKey] === 'object' ? light.docs[docKey] : {};
        const firstPreview = getFirstLocalOrStoredPreviewV480(sourceDoc);
        const sourcePages = Array.isArray(sourceDoc.pages) ? sourceDoc.pages : [];
        const lightPages = Array.isArray(doc.pages) ? doc.pages : [];

        doc.previewDataUrl = firstPreview || '';
        doc.editDataUrl = '';
        doc.originalDataUrl = '';
        doc.correctedDataUrl = '';
        doc.dataUrl = '';
        doc.fileDataUrl = '';
        doc.pageCount = Number(doc.pageCount || sourcePages.length || lightPages.length || (firstPreview ? 1 : 0));

        // 페이지 배열은 파일명·페이지수 등 메타정보만 남기고 이미지 문자열은 doc.previewDataUrl 한 곳에만 둡니다.
        doc.pages = lightPages.map(function(page, index){
          page = page && typeof page === 'object' ? page : {};
          clearEmbeddedImageCopiesV480(page);
          page.previewDataUrl = '';
          page.editDataUrl = '';
          page.originalDataUrl = '';
          page.correctedDataUrl = '';
          page.dataUrl = '';
          page.fileDataUrl = '';
          page.localPreviewStoredOnDocument = index === 0 && !!firstPreview;
          return page;
        });
        if (!doc.pages.length && firstPreview) {
          doc.pages = [{
            fileName: doc.fileName || sourceDoc.fileName || '첨부파일',
            previewDataUrl: '',
            editDataUrl: '',
            localPreviewStoredOnDocument: true
          }];
        }
        doc.storageNote = '브라우저에는 서류별 첫 미리보기 한 개만 저장하고 원본 파일은 서버 저장으로 처리합니다.';
        light.docs[docKey] = doc;
      });
      light.storageNote = '저장공간 보호를 위해 중복 사진문자열을 제거하고 서류별 첫 미리보기만 저장됨';
      light.localPreviewDeduplicatedV480 = true;
      return light;
    }

    function makeBundleCode(equipmentNo) {
      const cleaned = String(equipmentNo || '').replace(/\s+/g, '').toUpperCase();
      const now = new Date();
      const yymmdd = String(now.getFullYear()).slice(2) + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0');
      const seed = cleaned + '|' + Date.now() + '|' + Math.random();
      let hash = 2166136261;
      for (let i = 0; i < seed.length; i++) {
        hash ^= seed.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      const hashPart = Math.abs(hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(-6);
      return 'SP-' + yymmdd + '-' + hashPart.slice(0, 3) + hashPart.slice(3) + '-' + randomCodeBlock(4) + '-' + randomCodeBlock(4);
    }

    function randomCodeBlock(length) {
      const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
      const values = new Uint32Array(length);
      if (window.crypto && crypto.getRandomValues) {
        crypto.getRandomValues(values);
      } else {
        for (let i = 0; i < length; i++) values[i] = Math.floor(Math.random() * 4294967295);
      }
      let out = '';
      for (let i = 0; i < length; i++) out += chars[values[i] % chars.length];
      return out;
    }

    function makeQrLink(code) {
      const qrShare = getQrShareModule();
      if (qrShare.makeQrLink) return qrShare.makeQrLink(code);
      const baseUrl = window.location.href.split('#')[0];
      return baseUrl + '#qr=' + encodeURIComponent(code);
    }

// ---- merged from app-register-share-payment-08.js ----
// SitePass v23.7.350 - app-register-share-payment finer split (08/15)
function makeQrUrl(link, size = 180) {
      const qrShare = getQrShareModule();
      if (qrShare.makeQrUrl) return qrShare.makeQrUrl(link, size);
      return 'https://api.qrserver.com/v1/create-qr-code/?size=' + size + 'x' + size + '&data=' + encodeURIComponent(link || '');
    }

    function renderAlertPreview() {
      const activeDefs = getActiveDocDefs().filter(doc => doc.expiry);
      const rows = activeDefs.map(def => {
        const input = document.querySelector('[data-date-key="' + def.dateKey + '"]');
        const value = input?.value || '';
        const card = input ? input.closest('.doc-card') : null;
        const expireDate = getEffectiveExpireDateForDocCardV478(card, value);
        const text = value
          ? (isEducationPlus3YearsCardV478(card)
              ? ('이수일 ' + value + ' / 3년 뒤 ' + expireDate + ' / ' + getDdayText(expireDate))
              : (value + ' / ' + getDdayText(expireDate)))
          : '날짜 없음';
        return '<div class="line"><b>' + escapeHtml(def.groupTitle + ' - ' + def.dateLabel) + '</b><span>' + escapeHtml(text) + '</span></div>';
      }).join('');
      const box = document.getElementById('alertPreview');
      if (box) box.innerHTML = rows || '<div class="empty">만료일을 입력하는 서류가 없습니다.</div>';
    }

    function getShareItemLabel(item) {
      const recipientView = getRecipientViewModule();
      if (recipientView.getShareItemLabel) return recipientView.getShareItemLabel(item);
      if (!item) return '';
      return (item.equipmentName || '장비명 없음') + ' / ' + (item.equipmentNo || '번호 없음');
    }

    function getItemTitle(item) {
      const recipientView = getRecipientViewModule();
      if (recipientView.getItemTitle) return recipientView.getItemTitle(item);
      return getShareItemLabel(item);
    }

    function getShareTitleForItems(items) {
      const recipientView = getRecipientViewModule();
      if (recipientView.getShareTitleForItems) return recipientView.getShareTitleForItems(items);
      const safe = (items || []).filter(Boolean);
      if (safe.length === 1) return getShareItemLabel(safe[0]) + ' 서류';
      if (!safe.length) return 'SitePass 담당자 서류';
      return 'SitePass 장비서류 ' + safe.length + '건';
    }

    function getShareSubtitle(item) {
      const recipientView = getRecipientViewModule();
      if (recipientView.getShareSubtitle) return recipientView.getShareSubtitle(item);
      return '현장 반입서류 확인 · 다운로드/프린트 전용';
    }

    function getIncludedGroupText(item) {
      const recipientView = getRecipientViewModule();
      if (recipientView.getIncludedGroupText) return recipientView.getIncludedGroupText(item);
      const names = item?.bundleMeta?.includedGroupNames;
      if (Array.isArray(names) && names.length) {
        const out = names.slice();
        const meta = item.bundleMeta || {};
        const workerIndex = out.indexOf('인부서류');
        const workerCount = Number(meta.workerPeopleCount || (Array.isArray(item.workerPeople) ? item.workerPeople.length : 0));
        if (workerIndex >= 0 && workerCount) {
          out[workerIndex] = '인부서류 ' + workerCount + '명(보통 ' + (meta.normalWorkerCount || 0) + '명 / 특수 ' + (meta.specialWorkerCount || 0) + '명)';
        }
        return out.join(', ');
      }
      if (item?.type === 'BUNDLE') return '장비서류';
      return '장비서류';
    }


    function getDeadlineDiffDays(dateValue) {
      if (!dateValue) return null;
      const today = new Date();
      today.setHours(0,0,0,0);
      const d = new Date(dateValue);
      if (Number.isNaN(d.getTime())) return null;
      d.setHours(0,0,0,0);
      return Math.ceil((d - today) / (1000 * 60 * 60 * 24));
    }

    function getD7DeadlineDocs(item) {
      return getDisplayDocs(item).filter(doc => {
        if (!doc || !doc.expiry || !doc.expireDate) return false;
        if (!doc.fileName && !getDocPagesFromDoc(doc).length) return false;
        const diff = getDeadlineDiffDays(doc.expireDate);
        return diff !== null && diff <= 7;
      }).sort((a, b) => getDeadlineDiffDays(a.expireDate) - getDeadlineDiffDays(b.expireDate));
    }

    function getServiceOverdueDays(item) {
      const payments = getAdminPaymentsModule();
      if (payments.getServiceOverdueDays) return payments.getServiceOverdueDays(item);
      if (!item || !item.trialEndsAt) return null;
      const end = new Date(item.trialEndsAt);
      if (Number.isNaN(end.getTime())) return null;
      const today = new Date();
      today.setHours(0,0,0,0);
      end.setHours(0,0,0,0);
      const diff = Math.ceil((end - today) / (1000 * 60 * 60 * 24));
      return diff < 0 ? Math.abs(diff) : 0;
    }

    function isServiceGrace14Over(item) {
      const payments = getAdminPaymentsModule();
      if (payments.isServiceGrace14Over) return payments.isServiceGrace14Over(item);
      const overdueDays = getServiceOverdueDays(item);
      return overdueDays !== null && overdueDays >= 14;
    }

    function renderD7DeadlineNotice(item) {
      const docs = getD7DeadlineDocs(item);
      if (!docs.length) return '';
      const rows = docs.map(doc => {
        const title = (doc.groupTitle ? doc.groupTitle + ' - ' : '') + doc.title;
        return '<li>' + escapeHtml(title) + ' · ' + escapeHtml(getDdayText(doc.expireDate)) + ' · ' + escapeHtml(doc.expireDate) + '</li>';
      }).join('');
      return '<div class="deadline-alert-box"><b>만료임박 서류(D-7 이내)</b><ul>' + rows + '</ul></div>';
    }

    function getAdminListQuickFilterLabel(filterKey) {
      const labels = {
        all:'전체 장비서류',
        paused:'QR 일시정지',
        expiring:'서류 만료임박',
        expired:'서류 만료',
        grace14:'유예 14일 이상'
      };
      return labels[filterKey] || '전체 장비서류';
    }

    function itemMatchesAdminListQuickFilter(item, filterKey) {
      if (!filterKey || filterKey === 'all') return true;
      if (filterKey === 'paused') return isQrPaused(item);
      if (filterKey === 'expiring') return Object.values(item.docs || {}).some(doc => (doc.status || getDocStatus(doc)) === '만료임박');
      if (filterKey === 'expired') return Object.values(item.docs || {}).some(doc => (doc.status || getDocStatus(doc)) === '만료');
      if (filterKey === 'grace14') return isServiceGrace14Over(item);
      return true;
    }

    function openAdminListQuickFilter(filterKey) {
      const archive = getArchiveModule();
      if (archive.openAdminListQuickFilter) return archive.openAdminListQuickFilter(filterKey);
      adminListQuickFilter = filterKey || 'all';
      showScreen('listScreen');
    }

    function clearAdminListQuickFilter() {
      const archive = getArchiveModule();
      if (archive.clearAdminListQuickFilter) return archive.clearAdminListQuickFilter();
      adminListQuickFilter = 'all';
      renderList();
    }

    function openAdminContactManager() {
      showScreen('adminScreen');
      setTimeout(() => {
        const card = document.getElementById('adminContactManagerCard');
        if (card) card.scrollIntoView({ behavior:'smooth', block:'start' });
      }, 80);
    }

    function renderList() {
      const archive = getArchiveModule();
      if (archive.renderList) return archive.renderList();
      const box = document.getElementById('equipmentList');
      if (box) box.innerHTML = '<div class="empty">보관함 모듈을 불러오지 못했습니다. 최신 수정본을 다시 올려주세요.</div>';
    }

    function selectAllListItems(checked) {
      const archive = getArchiveModule();
      if (archive.selectAllListItems) return archive.selectAllListItems(checked);
    }

    function getSelectedListCodes() {
      const archive = getArchiveModule();
      return archive.getSelectedListCodes ? archive.getSelectedListCodes() : [];
    }

    function getSevenDaysFromNowMs() {
      const qrShare = getQrShareModule();
      if (qrShare.getManagerShareExpireFromNowMs) return qrShare.getManagerShareExpireFromNowMs();
      return Date.now() + (1 * 24 * 60 * 60 * 1000);
    }

    function refreshManagerExpiryForCodes(codes) {
      const uniqueCodes = Array.from(new Set((codes || []).filter(Boolean)));
      if (!uniqueCodes.length) return [];
      const expireAt = getSevenDaysFromNowMs();
      const expireIso = new Date(expireAt).toISOString();
      const updated = [];

      // v23.7.496: 선택 보내기 때 장비 전체(사진 포함)를 localStorage에 다시 저장하지 않습니다.
      // 담당자 링크의 실제 만료 기준은 sitepass_public_shares.expires_at이므로,
      // 현재 메모리 항목만 갱신하고 아래 서버 공유 저장에서 확정합니다.
      uniqueCodes.forEach(function(code) {
        const item = getItemByCode(code);
        if (!item || isServiceShareBlocked(item)) return;
        item.managerExpireAt = expireIso;
        item.updatedAt = new Date().toISOString();
        updated.push(item);
      });
      try { rememberRuntimeEquipmentItems(updated); } catch (e) {}
      return updated;
    }

    function getCodeFromManagerLink(link) {
      const parsed = parseManagerHash(String(link || '').includes('#manager=') ? '#' + String(link || '').split('#')[1] : link);
      return parsed.code || '';
    }

    function getItemsFromCodes(codes) {
      const archive = getArchiveModule();
      return archive.getItemsFromCodes ? archive.getItemsFromCodes(codes) : (codes || []).map(code => getItemByCode(code)).filter(Boolean);
    }

    function getSelectedListItemsForShare() {
      const archive = getArchiveModule();
      return archive.getSelectedListItemsForShare ? archive.getSelectedListItemsForShare() : [];
    }

    function shareOneListItem(code) {
      const archive = getArchiveModule();
      if (archive.shareOneListItem) return archive.shareOneListItem(code);
      shareOneListItemKakao(code);
    }

    function shareSelectedListItems() {
      const archive = getArchiveModule();
      if (archive.shareSelectedListItems) return archive.shareSelectedListItems();
      shareSelectedListItemsKakao();
    }

    function shareOneListItemKakao(code) {
      const archive = getArchiveModule();
      if (archive.shareOneListItemKakao) return archive.shareOneListItemKakao(code);
    }

    function shareOneListItemSms(code) {
      const archive = getArchiveModule();
      if (archive.shareOneListItemSms) return archive.shareOneListItemSms(code);
    }

