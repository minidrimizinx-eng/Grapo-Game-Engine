(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.GrapoTransform2D = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DEFAULTS = Object.freeze({
    handleSizeCss: 9,
    handleHitRadiusCss: 10,
    rotationGapCss: 28,
    rotationSnapDegrees: 15,
    cornerAspectByDefault: true,
    shiftLocksAspect: true,
    shiftSnapsRotation: true,
    minSizeCss: 6
  });

  const HANDLE_AXES = Object.freeze({
    nw: [-1, -1], n: [0, -1], ne: [1, -1],
    w: [-1, 0], e: [1, 0],
    sw: [-1, 1], s: [0, 1], se: [1, 1]
  });

  function rotatePoint(point, angle) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return {
      x: point.x * cos - point.y * sin,
      y: point.x * sin + point.y * cos
    };
  }

  function inverseRotatePoint(point, angle) {
    return rotatePoint(point, -angle);
  }

  function addPoints(a, b) {
    return { x: a.x + b.x, y: a.y + b.y };
  }

  function normalizeDegrees(value) {
    const normalized = Number(value) % 360;
    return normalized < 0 ? normalized + 360 : normalized;
  }

  function handleLayout(geometry, rotationGap) {
    const halfWidth = Math.max(0, Number(geometry.width) || 0) / 2;
    const halfHeight = Math.max(0, Number(geometry.height) || 0) / 2;
    const center = geometry.center || { x: 0, y: 0 };
    const angle = Number(geometry.angle) || 0;
    const gap = Math.max(0, Number(rotationGap) || 0);
    const handles = Object.entries(HANDLE_AXES).map(([id, [axisX, axisY]]) => {
      const local = { x: axisX * halfWidth, y: axisY * halfHeight };
      return { id, axisX, axisY, local, point: addPoints(center, rotatePoint(local, angle)) };
    });
    const rotationLocal = { x: 0, y: -halfHeight - gap };
    handles.push({
      id: "rotate",
      axisX: 0,
      axisY: -1,
      local: rotationLocal,
      point: addPoints(center, rotatePoint(rotationLocal, angle))
    });
    return handles;
  }

  function hitTestHandle(handles, point, radius) {
    const limit = Math.max(0, Number(radius) || 0);
    let winner = null;
    let winnerDistance = Infinity;
    for (const handle of handles || []) {
      const distance = Math.hypot(point.x - handle.point.x, point.y - handle.point.y);
      if (distance <= limit && distance < winnerDistance) {
        winner = handle;
        winnerDistance = distance;
      }
    }
    return winner;
  }

  function pointInRotatedRect(point, geometry, padding) {
    const center = geometry.center || { x: 0, y: 0 };
    const local = inverseRotatePoint({ x: point.x - center.x, y: point.y - center.y }, Number(geometry.angle) || 0);
    const extra = Math.max(0, Number(padding) || 0);
    return Math.abs(local.x) <= Math.max(0, Number(geometry.width) || 0) / 2 + extra
      && Math.abs(local.y) <= Math.max(0, Number(geometry.height) || 0) / 2 + extra;
  }

  function resizeFromPointer(options) {
    const handle = typeof options.handle === "string"
      ? { id: options.handle, axisX: HANDLE_AXES[options.handle]?.[0], axisY: HANDLE_AXES[options.handle]?.[1] }
      : options.handle;
    if (!handle || !HANDLE_AXES[handle.id]) return null;
    const axisX = Number(handle.axisX ?? HANDLE_AXES[handle.id][0]);
    const axisY = Number(handle.axisY ?? HANDLE_AXES[handle.id][1]);
    const width = Math.max(0.000001, Number(options.width) || 0);
    const height = Math.max(0.000001, Number(options.height) || 0);
    const center = options.center || { x: 0, y: 0 };
    const angle = Number(options.angle) || 0;
    const minSize = Math.max(0.000001, Number(options.minSize) || 0.000001);
    const aspect = width / height;
    const anchorLocal = { x: -axisX * width / 2, y: -axisY * height / 2 };
    const anchor = addPoints(center, rotatePoint(anchorLocal, angle));
    const pointerFromAnchor = inverseRotatePoint({
      x: options.pointer.x - anchor.x,
      y: options.pointer.y - anchor.y
    }, angle);

    let signedWidth = axisX ? axisX * pointerFromAnchor.x : width;
    let signedHeight = axisY ? axisY * pointerFromAnchor.y : height;
    const widthSign = signedWidth < 0 ? -1 : 1;
    const heightSign = signedHeight < 0 ? -1 : 1;
    signedWidth = widthSign * Math.max(minSize, Math.abs(signedWidth));
    signedHeight = heightSign * Math.max(minSize, Math.abs(signedHeight));

    if (options.lockAspect) {
      if (axisX && axisY) {
        const widthChange = Math.abs(Math.abs(signedWidth) / width - 1);
        const heightChange = Math.abs(Math.abs(signedHeight) / height - 1);
        if (widthChange >= heightChange) signedHeight = heightSign * Math.max(minSize, Math.abs(signedWidth) / aspect);
        else signedWidth = widthSign * Math.max(minSize, Math.abs(signedHeight) * aspect);
      } else if (axisX) {
        signedHeight = Math.max(minSize, Math.abs(signedWidth) / aspect);
      } else if (axisY) {
        signedWidth = Math.max(minSize, Math.abs(signedHeight) * aspect);
      }
    }

    const draggedVector = {
      x: axisX ? axisX * signedWidth : 0,
      y: axisY ? axisY * signedHeight : 0
    };
    const centerFromAnchor = {
      x: axisX ? draggedVector.x / 2 : 0,
      y: axisY ? draggedVector.y / 2 : 0
    };
    const nextCenter = addPoints(anchor, rotatePoint(centerFromAnchor, angle));
    const startScaleX = Number.isFinite(Number(options.scaleX)) ? Number(options.scaleX) : 1;
    const startScaleY = Number.isFinite(Number(options.scaleY)) ? Number(options.scaleY) : 1;

    return {
      center: nextCenter,
      width: Math.abs(signedWidth),
      height: Math.abs(signedHeight),
      scaleX: axisX && signedWidth < 0 ? -startScaleX : startScaleX,
      scaleY: axisY && signedHeight < 0 ? -startScaleY : startScaleY,
      flippedX: Boolean(axisX && signedWidth < 0),
      flippedY: Boolean(axisY && signedHeight < 0),
      anchor
    };
  }

  function rotationFromPointer(options) {
    const center = options.center || { x: 0, y: 0 };
    const pointerAngle = Math.atan2(options.pointer.y - center.y, options.pointer.x - center.x);
    const startPointerAngle = Number(options.startPointerAngle) || 0;
    let degrees = Number(options.startDegrees) || 0;
    degrees += ((pointerAngle - startPointerAngle) * 180) / Math.PI;
    const snap = Number(options.snapDegrees) || 0;
    if (options.snap && snap > 0) degrees = Math.round(degrees / snap) * snap;
    return normalizeDegrees(degrees);
  }

  function cursorForHandle(handleId, angleRadians) {
    if (handleId === "rotate") return "grab";
    const axes = HANDLE_AXES[handleId];
    if (!axes) return "default";
    const localDegrees = Math.atan2(axes[1], axes[0]) * 180 / Math.PI;
    const degrees = normalizeDegrees(localDegrees + (Number(angleRadians) || 0) * 180 / Math.PI);
    const bucket = Math.round(degrees / 45) % 4;
    return ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][bucket];
  }

  return Object.freeze({
    DEFAULTS,
    HANDLE_AXES,
    rotatePoint,
    inverseRotatePoint,
    normalizeDegrees,
    handleLayout,
    hitTestHandle,
    pointInRotatedRect,
    resizeFromPointer,
    rotationFromPointer,
    cursorForHandle
  });
});
