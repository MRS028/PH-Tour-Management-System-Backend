import { Request, Response, Router } from "express";
import { envVars } from "../../config/env";
import { catchAsync } from "../../utils/catchAsync";
import { Tour } from "../tour/tour.model";

const xmlEscape = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c] ?? c);

/** GET /sitemap.xml — public pages plus every tour, built from the database. */
export const SitemapRoutes = Router();

SitemapRoutes.get(
  "/sitemap.xml",
  catchAsync(async (_req: Request, res: Response) => {
    const base = envVars.FRONTEND_URL.replace(/\/$/, "");
    const tours = await Tour.find().select("slug updatedAt").sort("-updatedAt").lean<{ slug: string; updatedAt?: Date }[]>();

    const pages: { loc: string; lastmod?: Date; priority: string; changefreq: string }[] = [
      { loc: "/", priority: "1.0", changefreq: "weekly" },
      { loc: "/tours", priority: "0.9", changefreq: "daily", lastmod: tours[0]?.updatedAt },
      { loc: "/destinations", priority: "0.7", changefreq: "weekly" },
      { loc: "/about", priority: "0.4", changefreq: "monthly" },
      { loc: "/contact", priority: "0.4", changefreq: "monthly" },
      { loc: "/terms", priority: "0.2", changefreq: "yearly" },
      { loc: "/privacy", priority: "0.2", changefreq: "yearly" },
      ...tours.map((t) => ({ loc: `/tours/${t.slug}`, lastmod: t.updatedAt, priority: "0.8", changefreq: "weekly" })),
    ];

    const body = pages
      .map(
        (p) =>
          `  <url><loc>${xmlEscape(base + p.loc)}</loc>${p.lastmod ? `<lastmod>${new Date(p.lastmod).toISOString().slice(0, 10)}</lastmod>` : ""}<changefreq>${p.changefreq}</changefreq><priority>${p.priority}</priority></url>`,
      )
      .join("\n");

    res
      .type("application/xml")
      .set("Cache-Control", "public, max-age=3600")
      .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
  }),
);
