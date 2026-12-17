'use strict';
globalThis.InventoryAPI = (() => {
  async function request(body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch('/api/inventory', {
        signal: controller.signal,
        cache: 'no-store',
        ...(body && { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      });
      const result = await response.json();
      if (!response.ok) {
        const error = new Error(result.error || 'Không thể truy cập sổ kho.');
        error.status = response.status;
        throw error;
      }
      if (!Number.isSafeInteger(result.revision)) throw new Error();
      return result;
    } catch (error) {
      if (error.status) throw error;
      throw new Error(
        body
          ? 'Chưa xác định được kết quả lưu. Kiểm tra kết nối và sổ kho trước khi thử lại.'
          : 'Không tải được sổ kho. Hãy kiểm tra kết nối và máy chủ.'
      );
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    read: () => request(),
    save: (revision, data) => request({ revision, data }),
  };
})();
