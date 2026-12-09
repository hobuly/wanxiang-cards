/* 离线烘焙贴图（内联 data URL，避免 file:// 下 WebGL 采样本地图片被拒）。
   由 tools 目录下的离线烘焙脚本 生成；没有烘焙时 PACK3D 退回到解析法线 + 程序化环境。 */
window.PACK_MAPS = null;
