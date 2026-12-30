// 后端服务地址（唯一需要按环境修改的地方）
// 本地开发：保持默认，微信开发者工具需勾选「详情 → 本地设置 → 不校验合法域名…」
// 生产环境：改为 https 域名，并在微信公众平台配置 request 合法域名
// 2026-12-24：切生产 https://exam.qdyhjz.cn（域名验证文件已部署，request 合法域名需在公众平台配置）
const BASE_URL = 'https://exam.qdyhjz.cn'

module.exports = { BASE_URL }
