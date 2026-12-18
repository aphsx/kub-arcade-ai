/**
 * Human-readable Thai/English error decoder for KUB Mainnet (96) wagmi/viem/RPC errors.
 */

export interface DecodedKubError {
  title: string
  detail: string
  retryable: boolean
}

export function decodeKubError(err: unknown): DecodedKubError {
  const raw =
    err instanceof Error
      ? `${err.name}: ${err.message}`
      : typeof err === 'string'
        ? err
        : String(err ?? 'Unknown error')

  const lower = raw.toLowerCase()

  if (
    lower.includes('userrejectedrequesterror') ||
    lower.includes('user rejected') ||
    lower.includes('user denied') ||
    lower.includes('rejected the request') ||
    lower.includes('action_rejected') ||
    lower.includes('code: 4001')
  ) {
    return {
      title: 'ยกเลิกการยืนยันใน Wallet',
      detail: 'คุณกดยกเลิกธุรกรรมในกระเป๋า สามารถกดลองใหม่ได้ทุกเมื่อโดยไม่เสียค่าแก๊ส',
      retryable: true,
    }
  }

  if (
    lower.includes('insufficient funds') ||
    lower.includes('insufficient balance') ||
    lower.includes('exceeds balance')
  ) {
    return {
      title: 'KUB ไม่พอสำหรับค่าแก๊สหรือราคาสินค้า',
      detail: 'กรุณาตรวจสอบยอด KUB บน KUB Mainnet (96) ให้เพียงพอสำหรับราคาสินค้า + ค่าแก๊ส (~0.001 KUB)',
      retryable: true,
    }
  }

  if (
    lower.includes('403') ||
    lower.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('cloudflare')
  ) {
    return {
      title: 'KUB RPC หนาแน่นชั่วคราว (Rate Limit)',
      detail: 'ระบบ RPC สาธารณะจำกัดคำขอชั่วคราว รอ 5–10 วินาทีแล้วกดลองใหม่อีกครั้ง',
      retryable: true,
    }
  }

  if (
    lower.includes('allowance') ||
    lower.includes('usdt') ||
    lower.includes('transferfrom')
  ) {
    return {
      title: 'USDT Allowance ต้องรีเซ็ตเป็น 0 ก่อน',
      detail: 'Bridged USDT บน KUB Chain ต้องรีเซ็ตสิทธิ์เก่าเป็น 0 ก่อนตั้งค่าใหม่ ระบบจะส่ง 2 คำขอให้กดยืนยันตามลำดับ',
      retryable: true,
    }
  }

  if (lower.includes('chain') && (lower.includes('96') || lower.includes('mismatch') || lower.includes('switch'))) {
    return {
      title: 'เครือข่ายไม่ตรงกับ KUB Mainnet (96)',
      detail: 'กรุณาสลับเครือข่ายใน Wallet เป็น KUB Mainnet (Chain ID: 96) แล้วลองใหม่',
      retryable: true,
    }
  }

  const shortMsg = raw.replace(/\s+/g, ' ').slice(0, 140)
  return {
    title: 'ธุรกรรมไม่สำเร็จบน KUB Mainnet',
    detail: shortMsg || 'กรุณาตรวจสอบการเชื่อมต่อกระเป๋าและลองใหม่อีกครั้ง',
    retryable: true,
  }
}
