/**
 * Local-only mock of an OpenAI-compatible chat provider for the radar smoke.
 * NOT shipped to production: the deployed worker uses the real Workers AI
 * binding / real secrets. This server exists so the sandbox can prove the
 * FULL deployed code path (httpProviderChat → extractModelJson → Zod gate →
 * normalize → sanitize) with a realistic Persian radar payload.
 */
import { createServer } from "node:http";

// A stray foreign glyph on purpose: the route's sanitize layer must strip it
// before the response reaches the client — the smoke asserts its absence.
const RADAR_JSON = JSON.stringify({
  summary: "ایده روی مسئلهٔ مشخصی بنا شده؛ فرضیه‌های زیر 缺 مشورتی‌اند و باید با شواهد سنجیده شوند.",
  proposals: [
    {
      title: "اشتراک ماهانه برای بنیان‌گذاران فاز اول",
      description: "بستهٔ پایه با سه اعتبارسنجی در ماه؛ 缺 درآمد تکرارشونده از همان مشتری هدف ثبت‌شده.",
      revenueModel: "اشتراک ماهانه با دو سطح قیمت",
      horizon: "QUICK_WIN",
      pros: ["درآمد تکرارشونده", "شروع کم‌هزینه"],
      cons: ["نیاز به ارزش اثبات‌شده برای نگه‌داشتن مشتری"],
      suggestedAction: "این هفته صفحهٔ قیمت را با پنج بنیان‌گذار بسنجید.",
      evidenceNeed: "پنج گفت‌وگوی ثبت‌شده با مشتری هدف",
    },
    {
      title: "بستهٔ گزارش اعتبارسنجی یک‌باره",
      description: "گزارش عمیق برای یک ایده؛ درآمد بدون تعهد اشتراک.",
      revenueModel: "پرداخت یک‌باره برای هر گزارش",
      horizon: "QUICK_WIN",
      pros: ["سد خرید پایین"],
      cons: ["درآمد غیرتکرارشونده"],
      suggestedAction: "یک گزارش نمونه بسازید و به سه کاربر امروزی عرضه کنید.",
      evidenceNeed: "نرخ پرداخت سه کاربر آزمایشی",
    },
    {
      title: "همکاری با فضاهای کار اشتراکی",
      description: "فروش سازمانی کوچک از طریق فضاها؛ میان‌مدت.",
      revenueModel: "کمیسیون معرفی + طرح سازمانی",
      horizon: "MID_TERM",
      pros: ["دسترسی به مشتریان گروهی"],
      cons: ["چرخهٔ فروش طولانی‌تر"],
      suggestedAction: "با دو فضای کار محلی جلسهٔ معرفی بگذارید.",
      evidenceNeed: "پاسخ دو مدیر فضا به پیشنهاد",
    },
  ],
});

createServer((req, res) => {
  res.writeHead(200, { "content-type": "application/json" });
  res.end(
    JSON.stringify({
      choices: [{ message: { content: RADAR_JSON } }],
    })
  );
}).listen(8787, "127.0.0.1", () => console.log("mock provider on 127.0.0.1:8787"));
