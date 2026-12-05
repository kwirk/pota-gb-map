import './style.css';
import 'ol-layerswitcher/dist/ol-layerswitcher.css';
import 'ol-popup/dist/ol-popup.css';

import {
  Collection, Feature, Map, View,
} from 'ol';
import LayerGroup from 'ol/layer/Group';
import ImageLayer from 'ol/layer/Image';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import OSM from 'ol/source/OSM';
import RasterSource from 'ol/source/Raster';
import XYZ from 'ol/source/XYZ';
import TileGrid from 'ol/tilegrid/TileGrid';
import {bbox as bboxStrategy} from 'ol/loadingstrategy';
import proj4 from 'proj4';
import {register} from 'ol/proj/proj4';
import {Projection, fromLonLat, toLonLat, transformExtent} from 'ol/proj';
import {
  buffer,
  containsCoordinate,
  extend,
  getCenter,
  intersects,
} from 'ol/extent';
import {EsriJSON, GeoJSON} from 'ol/format';
import {
  Circle as CircleStyle,
  Fill,
  RegularShape,
  Stroke,
  Style,
  Text,
} from 'ol/style';
import Polygon, {circular} from 'ol/geom/Polygon';
import LineString from 'ol/geom/LineString';
import Point from 'ol/geom/Point';
import {
  Attribution,
  Control,
  Rotate,
  ScaleLine,
  Zoom,
} from 'ol/control';
import Link from 'ol/interaction/Link';
import LayerSwitcher from 'ol-layerswitcher';
import Popup from 'ol-popup';
import { LRUCache } from 'lru-cache';

import VectorTileLayer from 'ol/layer/VectorTile';
import VectorTileSource from 'ol/source/VectorTile';
import { applyStyle } from 'ol-mapbox-style';

import {cachedFeaturesLoader, cacheGridStrategy} from './cachedFeatureLoader';

import NI_AONB from './data/NI_AONB.json?url';
import NI_ASSI from './data/NI_ASSI.json?url';
import NI_NNR from './data/NI_NNR.json?url';
import NI_SAC from './data/NI_SAC.json?url';
import NI_SPA from './data/NI_SPA.json?url';
import HEMA from './data/HEMA.json?url';
import WCA from './data/WCA.json?url';
import WWFF from './data/WWFF.json?url';
import TRIGPOINTS from './data/trigpoints.json?url';
import OSNI_TRIGPOINTS from './data/osni_trigpoints.json?url';
import MOTA from './data/MOTA.json?url';
import WOTA from './data/WOTA.json?url';
import IOTA from './data/IOTA.json?url';
import LLOTA from './data/LLOTA.json?url';
import TOTA from './data/TOTA.json?url';
import PARC from './data/PARC.json?url';
import FIFE_COAST_PATH from './data/fife_coast_path.json?url';
import MONARCHS_WAY from './data/monarchs_way.json?url';

import NATIONAL_FOREST from './data/national_forest.json?url';

const mapOptions = {
  textSize: parseFloat(localStorage.getItem('textSize')) || 1.0,
  activeLayers: new Collection(localStorage.getItem('activeLayers')?.split(' ') || []),
};

// Setup the EPSG:27700 (British National Grid) projection.
proj4.defs('EPSG:27700', '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs');
proj4.defs('EPSG:29902', '+proj=tmerc +lat_0=53.5 +lon_0=-8 +k=1.000035 +x_0=200000 +y_0=250000 +a=6377340.189 +rf=299.3249646 +towgs84=482.5,-130.6,564.6,-1.042,-0.214,-0.631,8.15 +units=m +no_defs +type=crs');
proj4.defs('EPSG:32630', '+proj=utm +zone=30 +datum=WGS84 +units=m +no_defs +type=crs');
register(proj4);
const projection27700 = new Projection({
  code: 'EPSG:27700',
  extent: [-90607.34, -152247.02, 682220.39, 1247821.27],
});

const osGridPrefixes = [
  ['SV', 'SW', 'SX', 'SY', 'SZ', 'TV', 'TW'],
  ['SQ', 'SR', 'SS', 'ST', 'SU', 'TQ', 'TR'],
  ['SL', 'SM', 'SN', 'SO', 'SP', 'TL', 'TM'],
  ['SF', 'SG', 'SH', 'SJ', 'SK', 'TF', 'TG'],
  ['SA', 'SB', 'SC', 'SD', 'SE', 'TA', 'TB'],
  ['NV', 'NW', 'NX', 'NY', 'NZ', 'OV', 'OW'],
  ['NQ', 'NR', 'NS', 'NT', 'NU', 'OQ', 'OR'],
  ['NL', 'NM', 'NN', 'NO', 'NP', 'OL', 'OM'],
  ['NF', 'NG', 'NH', 'NJ', 'NK', 'OF', 'OG'],
  ['NA', 'NB', 'NC', 'ND', 'NE', 'OA', 'OB'],
  ['HV', 'HW', 'HX', 'HY', 'HZ', 'JV', 'JW'],
  ['HQ', 'HR', 'HS', 'HT', 'HU', 'JQ', 'JR'],
  ['HL', 'HM', 'HN', 'HO', 'HP', 'JL', 'JM'],
];

function OSGBPrefix(e, n) {
  return osGridPrefixes?.[Math.floor(n / 100000)]?.[Math.floor(e / 100000)];
}

function IrishPrefix(e, n) {
  const alphabet = 'ABCDEFGHJKLMNOPQRSTUVWXYZ';
  return alphabet[20 - Math.floor(n / 100000) * 5 + Math.floor(e / 100000)];
}

function MGRSPrefix(e, n) {
  const eAlphabet = 'STUVWXYZ';
  const nAlphabet = 'ABCDEFGHJKLMNPQRSTUV';
  const ePrefix = eAlphabet[Math.floor(e / 100000) - 1];
  const nPrefix = nAlphabet[(Math.floor(n / 100000) + 5) % 20]; // zone 'F' start
  return ePrefix + nPrefix;
}

function WABSquare(e, n, prefixFunc, projection) {
  const [eT, nT] = proj4('EPSG:27700', projection, [e, n]);
  const prefix = prefixFunc(eT, nT);
  if (prefix) {
    return `${prefix}${Math.floor((eT % 100000) / 10000)}${Math.floor((nT % 100000) / 10000)}`;
  }
}

function osGridToEastingNorthing(ngr) {
  const prefix = ngr.slice(0, 2);
  const precision = (ngr.length - 2) / 2;
  let easting = parseInt(ngr.slice(2, 2 + precision).padEnd(5, '0'), 10);
  let northing = parseInt(ngr.slice(2 + precision, 2 + 2 * precision).padEnd(5, '0'), 10);
  if (osGridPrefixes.some((row, northIndex) => {
    const eastIndex = row.indexOf(prefix);
    if (eastIndex >= 0) {
      northing += 100000 * northIndex;
      easting += 100000 * eastIndex;
    }
    return eastIndex >= 0;
  })) return [easting, northing];
  return undefined;
}

function getMaidenheadGrid(lon, lat, level) {
  let xg = (lon + 180) / 20;
  let yg = (lat + 90) / 10;
  let grid = String.fromCharCode(65 + Math.floor(xg));
  grid += String.fromCharCode(65 + Math.floor(yg));
  for (let n = 1; n < level; n += 1) {
    xg %= 1;
    yg %= 1;
    if (n % 2) {
      xg *= 10;
      yg *= 10;
      grid += Math.floor(xg).toString();
      grid += Math.floor(yg).toString();
    } else {
      xg *= 24;
      yg *= 24;
      grid += String.fromCharCode(65 + Math.floor(xg));
      grid += String.fromCharCode(65 + Math.floor(yg));
    }
  }
  return grid;
}

function getMaidenheadGridFeatures27700(extent, level) {
  const features = [];
  const newExtent = transformExtent(extent, projection27700, 'EPSG:4326');
  let step = 10;
  for (let n = 1; n < level; n += 1) {
    step /= (n % 2) ? 10 : 24;
  }
  const x0 = Math.floor(newExtent[0] / (2 * step)) * (2 * step);
  const y0 = Math.floor(newExtent[1] / step) * step;
  const xN = Math.ceil(newExtent[2] / (2 * step)) * (2 * step);
  const yN = Math.ceil(newExtent[3] / step) * step;
  for (let x = x0; x < xN; x += 2 * step) {
    for (let y = y0; y < yN; y += step) {
      const grid = getMaidenheadGrid(x + (level * 1e-3), y + (level * 1e-3), level);
      const feature = new Feature({
        geometry: new Polygon(
          [[[x, y],
            [x + (2 * step), y],
            [x + (2 * step), y + step],
            [x, y + step],
            [x, y]]],
        ).transform('EPSG:4326', projection27700),
      });
      feature.setId(grid);
      features.push(feature);
    }
  }
  return features;
}

const extentEngland = transformExtent([-6.302170, 49.923321, 1.867676, 55.801281], 'EPSG:4326', projection27700);
const extentScotland = transformExtent([-7.888184, 54.600710, -0.571289, 60.951777], 'EPSG:4326', projection27700);
const extentWales = transformExtent([-5.416260, 51.344339, -2.644958, 53.471700], 'EPSG:4326', projection27700);
const extentNorthernIreland = transformExtent([-8.206787, 53.994854, -5.405273, 55.404070], 'EPSG:4326', projection27700);
const extentJersey = transformExtent([-2.392273, 48.855967, -1.789261, 49.317255], 'EPSG:4326', projection27700);
const extentGuernsey = transformExtent([-3.065808, 49.327176, -2.081909, 49.959632], 'EPSG:4326', projection27700);
const extentChannelIslands = extend([...extentJersey], extentGuernsey);
const extentIsleOfMan = transformExtent([-4.899902, 53.972864, -4.196777, 54.490138], 'EPSG:4326', projection27700);
const extentIreland = transformExtent([-11.096191, 51.594714, -5.361328, 55.472483], 'EPSG:4326', projection27700);

function extentToCode(extent) {
  switch (extent) {
    case extentGuernsey:
      return 'GU';
    case extentJersey:
      return 'GJ';
    case extentIsleOfMan:
      return 'GD';
    case extentNorthernIreland:
      return 'GI';
    case extentWales:
      return 'GW';
    case extentScotland:
      return 'GM';
    case extentEngland:
      return 'G';
    default:
      return null;
  }
}

function locationToWABSquare(e, n) {
  let prefixFunc = OSGBPrefix;
  let projection = 'EPSG:27700';

  if (containsCoordinate(extentChannelIslands, [e, n])) {
    prefixFunc = MGRSPrefix;
    projection = 'EPSG:32630';
  } else if (containsCoordinate(extentIreland, [e, n])) {
    prefixFunc = IrishPrefix;
    projection = 'EPSG:29902';
  }
  return WABSquare(e, n, prefixFunc, projection);
}

const GeoJSON27700 = new GeoJSON({
  dataProjection: projection27700,
  featureProjection: projection27700,
});

class GeoJSONObjectID extends GeoJSON {
  readFeatureFromObject(object, options) {
    const feature = super.readFeatureFromObject(object, options);
    if (feature.get('OBJECTID')) {
      feature.setId(feature.get('OBJECTID'));
    } else if (feature.get('fid')) {
      feature.setId(feature.get('fid'));
    } else if (feature.get('Id')) {
      feature.setId(feature.get('Id'));
    }
    return feature;
  }
}

class GeoJSONReference extends GeoJSON {
  readFeatureFromObject(object, options) {
    const feature = super.readFeatureFromObject(object, options);
    feature.setId(feature.get('reference'));
    return feature;
  }
}

class GeoJSONWOTA extends GeoJSON {
  readFeatureFromObject(object, options) {
    const feature = super.readFeatureFromObject(object, options);
    feature.setId(feature.get('wotaId'));
    feature.set('reference', feature.get('wotaId'));
    feature.set('name', feature.get('title'));
    const [refPrefix, refNum] = feature.get('wotaId').split('-');
    const refFix = `${refPrefix}-${refPrefix === 'LDO' ? parseInt(refNum) + 214 : refNum}`;
    feature.set('refUrl', `${refFix}`);
    return feature;
  }
}

const GeoJSONObjectID27700 = new GeoJSONObjectID({
  dataProjection: projection27700,
  featureProjection: projection27700,
});

class EsriJSONObjectID extends EsriJSON {
  readFeatureFromObject(object, options) {
    return super.readFeatureFromObject(object, options, 'OBJECTID');
  }
}

// Convert MultiLineString into multiple LineString features
// Needed so labels work correctly
class EsriJSONMLS extends EsriJSON {
  readFeatures(source, options) {
    const features = [];
    super.readFeatures(source, options).forEach((baseFeature) => {
      if (baseFeature.getGeometry().getType() === 'MultiLineString') {
        baseFeature.getGeometry().getLineStrings().forEach((geometry, n) => {
          const feature = new Feature({
            ...baseFeature.getProperties(),
            geometry,
          });
          feature.setId(`${baseFeature.getId()}_${n}`);
          features.push(feature);
        });
      } else {
        features.push(baseFeature);
      }
    });
    return features;
  }
}

// Styles
function gridStyle(feature) {
  return new Style({
    stroke: new Stroke({
      color: 'rgba(100, 100, 100, 0.2)',
      width: 3,
    }),
    text: new Text({
      text: feature.getId(),
      font: 'bold 30px ui-rounded',
      stroke: new Stroke({color: 'rgba(100, 100, 100, 0.5)', width: 2}),
      fill: null,
    }),
  });
}

function createTextStyle(feature, resolution, text, color, offset = 15) {
  return new Text({
    text: text,
    scale: mapOptions.textSize,
    font: 'bold ui-rounded',
    textAlign: 'center',
    fill: new Fill({color: '#000000'}),
    stroke: new Stroke({color: color, width: 1}),
    offsetY: offset,
    overflow: (resolution < 15),
  });
}

function colorOpacity(color, opacity = 0.2) {
  return color.replace(/[\d.]+\)$/g, `${opacity})`);
}

const circleImageStyleCache = new LRUCache({max: 32});

function pointStyleFunction(feature, resolution, color, radius) {
  let text = feature.get('reference');
  if (resolution < 40) {
    text += ` ${feature.get('name')}`;
  }
  let circleRadius = 5;
  let circleColor = color;
  let textOffset = 15;
  if (radius && radius > circleRadius) {
    circleRadius = radius;
    circleColor = colorOpacity(color);
    textOffset = 1.5;
  }

  let circleImageStyle = circleImageStyleCache.get(`${circleRadius}${circleColor}`);
  if (circleImageStyle === undefined) {
    circleImageStyle = new CircleStyle({
      radius: circleRadius,
      fill: new Fill({color: circleColor}),
      stroke: new Stroke({color: '#000000', width: 1}),
    });
    circleImageStyleCache.set(`${circleRadius}${circleColor}`, circleImageStyle);
  }

  return new Style({
    image: circleImageStyle,
    text: createTextStyle(feature, resolution, text, color, textOffset),
  });
}

const triangleImageStyleCache = new LRUCache({max: 8});

function triangleStyleFunction(feature, resolution, color) {
  let text = feature.get('reference');
  if (resolution < 40) {
    text += ` ${feature.get('name')}`;
  }

  const analogue = feature.get('name').split(' ')[1].includes('A');
  const nModes = feature.get('name').split(' ')[1].length;
  const digital = (nModes > 1 && analogue) || (nModes > 0 && !analogue);
  const key = `${analogue}${digital}${color}`;
  let triangleImageStyle = triangleImageStyleCache.get(key);
  if (triangleImageStyle === undefined) {
    let rotation = 0;
    if (digital) {
      rotation += Math.PI / 2;
      if (analogue) {
        rotation += Math.PI / 2;
      }
    }
    triangleImageStyle = new RegularShape({
      fill: new Fill({color: color}),
      stroke: new Stroke({color: '#000000', width: 1}),
      points: 3,
      radius: 7,
      rotation: rotation,
    });
    triangleImageStyleCache.set(key, triangleImageStyle);
  }

  return new Style({
    image: triangleImageStyle,
    text: createTextStyle(feature, resolution, text, color, 15),
  });
}

function legendBox(color, border = true, pattern = false) {
  const backgroundColor = border ? 'white' : 'transparent';
  const borderColor = border ? color : colorOpacity(color, 0);

  let backgroundStyle = '';
  if (pattern) {
    const gradient = `repeating-linear-gradient(
      135deg,
      ${color},
      ${color} 2px,
      ${backgroundColor} 2px,
      ${backgroundColor} 10px
    )`;
    backgroundStyle = `background-color: ${backgroundColor}; background-image: ${gradient};`;
  } else {
    const solidFillColor = colorOpacity(color, border ? 0.2 : 0.5);
    backgroundStyle = `background-color: ${solidFillColor};`;
  }
  return `<div
            class="box"
            style="${backgroundStyle} border-color: ${borderColor}">
          </div>`;
}

function legendDot(color) {
  return `<div class="dot" style="background-color: ${color}"></div>`;
}

function legendTriangle(color, rotate = 0) {
  const transform = rotate === 0 ? '' : `transform: rotate(${rotate}deg);`;
  return `<div class="triangle" style="${transform}"><div class="inner-triangle" style="border-color: transparent transparent ${color} transparent;"></div></div>`;
}

function legendLine(color) {
  return `<div class="line" style="background-color: ${color}"></div>`;
}

function polygonStyleFunction(feature, resolution, text, color, bStroke = false, stroke = true, colorOverride = null) {
  return new Style({
    stroke: stroke ? new Stroke({
      color: bStroke ? '#000000' : color,
      width: bStroke ? 1 : 3,
    }) : undefined,
    fill: new Fill({
      color: colorOverride ?? colorOpacity(color, stroke ? 0.2 : 0.5),
    }),
    text: text ? createTextStyle(feature, resolution, text, color, 0) : undefined,
  });
}

const colorSSSI = 'rgba(0, 246, 171, 1)';
function polygonStyleFunctionSSSI(feature, resolution) {
  let text = feature.get('NAME');
  if (text === undefined) {
    text = feature.get('SSSI_NAME');
  }
  if (text === undefined) {
    text = feature.get('sssi_name');
  }
  return polygonStyleFunction(feature, resolution, text, colorSSSI);
}

const colorNNR = 'rgba(164, 180, 0, 1)';
function polygonStyleFunctionNNR(feature, resolution) {
  let text = feature.get('NAME');
  if (text === undefined) {
    text = feature.get('NNR_Name');
  }
  if (text === undefined) {
    text = feature.get('NNR_NAME');
  }
  return polygonStyleFunction(feature, resolution, text, colorNNR);
}

const colorLNR = 'rgba(110, 140, 0, 1)';
function polygonStyleFunctionLNR(feature, resolution) {
  let text = feature.get('NAME');
  if (text === undefined) {
    text = feature.get('lnr_name');
  }
  if (text === undefined) {
    text = feature.get('LNR_NAME');
  }
  return polygonStyleFunction(feature, resolution, text, colorNNR);
}

const colorCPK = 'rgba(255, 180, 0, 1)';
function polygonStyleFunctionCPK(feature, resolution) {
  let text = feature.get('NAME');
  if (text === undefined) {
    text = feature.get('Name');
  }
  if (text === undefined) {
    text = feature.get('name');
  }
  return polygonStyleFunction(feature, resolution, text, colorCPK);
}

const colorAONB = 'rgba(247, 0, 0, 1)';
function polygonStyleFunctionAONB(feature, resolution) {
  let text = feature.get('AONB_NAME');
  if (text === undefined) {
    text = feature.get('NAME');
  }
  if (text === undefined) {
    text = feature.get('name');
  }
  return polygonStyleFunction(feature, resolution, text, colorAONB);
}

function polygonStyleFunctionNSA(feature, resolution) {
  const text = feature.get('NSAName');
  return polygonStyleFunction(feature, resolution, text, colorAONB);
}

const colorSAC = 'rgba(126, 0, 76, 1)';
function polygonStyleFunctionSAC(feature, resolution) {
  let text = feature.get('SAC_NAME');
  if (text === undefined) {
    text = feature.get('SAC_name');
  }
  if (text === undefined) {
    text = feature.get('NAME');
  }
  return polygonStyleFunction(feature, resolution, text, colorSAC);
}

const colorSPA = 'rgba(200, 100, 50, 1)';
function polygonStyleFunctionSPA(feature, resolution) {
  let text = feature.get('SPA_NAME');
  if (text === undefined) {
    text = feature.get('SPA_Name');
  }
  if (text === undefined) {
    text = feature.get('NAME');
  }
  return polygonStyleFunction(feature, resolution, text, colorSPA);
}

const colorRSPB = 'rgba(76, 0, 126, 1)';
function polygonStyleFunctionRSPB(feature, resolution) {
  const text = feature.get('Name');
  return polygonStyleFunction(feature, resolution, text, colorRSPB);
}

const colorNP = 'rgba(0, 102, 0, 1)';
function polygonStyleFunctionNP(feature, resolution) {
  let text = feature.get('NPName');
  if (text === undefined) {
    text = feature.get('np_name');
  }
  if (text === undefined) {
    text = feature.get('NAME');
  }
  return polygonStyleFunction(feature, resolution, text, colorNP);
}

const colorFP = 'rgba(109, 179, 63, 1)';
function polygonStyleFunctionFP(feature, resolution) {
  let text = feature.get('FOREST_PAR');
  if (text === undefined) {
    text = feature.get('ASSET_NAME');
  }
  return polygonStyleFunction(feature, resolution, text, colorFP);
}

const colorCROW = 'rgba(255, 255, 0, 1)';
function polygonStyleFunctionCROW(feature, resolution) {
  return polygonStyleFunction(feature, resolution, null, colorCROW, false, false);
}

const colorUTLA = 'rgba(55, 71, 79, 1)';
const styleUTLABoundary = new Style({
  fill: new Fill({color: 'rgba(0, 0, 0, 0)'}),
  stroke: new Stroke({
    color: colorOpacity(colorUTLA, 0.8),
    width: 1.5,
    lineDash: [8, 5],
  }),
});

function getInsetUTLABoundary(feature, resolution) {
  const geometry = feature.getGeometry();
  const polygons = geometry.getType() === 'Polygon'
    ? [geometry]
    : geometry.getPolygons();
  let outerRing;
  let longestPerimeter = 0;

  polygons.forEach((polygon) => {
    const ring = polygon.getLinearRing(0).getCoordinates();
    let perimeter = 0;
    for (let i = 1; i < ring.length; i += 1) {
      perimeter += Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]);
    }
    if (perimeter > longestPerimeter) {
      longestPerimeter = perimeter;
      outerRing = ring;
    }
  });

  if (!outerRing || outerRing.length < 4) {
    return new LineString(outerRing || []);
  }

  const points = outerRing.slice(0, -1);
  const area = points.reduce((sum, point, index) => {
    const next = points[(index + 1) % points.length];
    return sum + (point[0] * next[1]) - (next[0] * point[1]);
  }, 0) / 2;
  const inward = area >= 0 ? 1 : -1;
  const offset = resolution * 8;
  const insetPoints = points.map((point, index) => {
    const previous = points[(index + points.length - 1) % points.length];
    const next = points[(index + 1) % points.length];
    const previousLength = Math.hypot(point[0] - previous[0], point[1] - previous[1]);
    const nextLength = Math.hypot(next[0] - point[0], next[1] - point[1]);
    if (!previousLength || !nextLength) return point;

    const previousNormal = [
      inward * -(point[1] - previous[1]) / previousLength,
      inward * (point[0] - previous[0]) / previousLength,
    ];
    const nextNormal = [
      inward * -(next[1] - point[1]) / nextLength,
      inward * (next[0] - point[0]) / nextLength,
    ];
    const normalX = previousNormal[0] + nextNormal[0];
    const normalY = previousNormal[1] + nextNormal[1];
    const normalLength = Math.hypot(normalX, normalY);
    if (!normalLength) return point;

    const unitX = normalX / normalLength;
    const unitY = normalY / normalLength;
    const projection = (unitX * nextNormal[0]) + (unitY * nextNormal[1]);
    const miterLength = Math.min(offset / Math.max(projection, 0.25), offset * 4);
    return [point[0] + (unitX * miterLength), point[1] + (unitY * miterLength)];
  });

  return new LineString([...insetPoints, insetPoints[0]]).simplify(resolution * 2);
}

function polygonStyleFunctionUTLA(feature, resolution) {
  const styles = [styleUTLABoundary];
  if (resolution < 85) {
    styles.push(new Style({
      geometry: getInsetUTLABoundary(feature, resolution),
      text: new Text({
        text: feature.get('CTYUA25NM'),
        font: 'bold 12px ui-rounded',
        placement: 'line',
        maxAngle: Math.PI / 3,
        overflow: false,
        fill: new Fill({color: colorUTLA}),
        stroke: new Stroke({color: 'rgba(255, 255, 255, 0.9)', width: 3}),
        scale: mapOptions.textSize,
      }),
    }));
  }
  return styles;
}

const ctyuaGeneralisedResolution = 21.3633;
const ctyuaDetailResolution = 1.3352;

function createCTYUALayer(variant, cache, layerOptions) {
  return new VectorLayer({
    ...layerOptions,
    popupField: 'CTYUA25NM',
    style: polygonStyleFunctionUTLA,
    source: new VectorSource({
      attributions: 'Boundaries:&nbsp;Office&nbsp;for&nbsp;National&nbsp;Statistics&nbsp;(2025).',
      format: new EsriJSON(),
      projection: projection27700,
      loader: cachedFeaturesLoader(cache),
      strategy: cacheGridStrategy,
      url: (extent) => `https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/Counties_and_Unitary_Authorities_December_2025_Boundaries_UK_${variant}/FeatureServer/0/query?`
        + 'f=json&returnGeometry=true&spatialRel=esriSpatialRelIntersects&geometry='
        + `{"xmin":${extent[0]},"xmax":${extent[2]},"ymin":${extent[1]},"ymax":${extent[3]},"spatialReference":{"wkid":27700}}&`
        + 'geometryType=esriGeometryEnvelope&inSR=27700&outFields=FID,CTYUA25CD,CTYUA25NM,CTYUA25NMW&outSR=27700',
    }),
  });
}

const colorLAKE = 'rgba(238, 0, 255, 1)';
function polygonStyleFunctionLAKE(feature, resolution) {
  let text = feature.get('NAME')
  if (text === 'unnamed'){
    text = ''
  }
  return polygonStyleFunction(feature, resolution, text, colorLAKE);
}

function lineStyleFunction(feature, resolution, text, color, overflow = true) {
  const width = Math.max(61 / resolution, 4); // ±100ft
  return new Style({
    stroke: new Stroke({
      color: width > 4 ? colorOpacity(color, 0.5) : color,
      width: width,
    }),
    text: new Text({
      text: text,
      scale: mapOptions.textSize,
      font: 'bold ui-rounded',
      placement: 'line',
      repeat: 500,
      maxAngle: 0,
      fill: new Fill({color: '#000000'}),
      stroke: new Stroke({color: color, width: 1}),
      overflow: overflow,
      offsetY: 15,
    }),
  });
}

const colorNATR = 'rgba(4, 126, 196, 1)';
const patternCanvas = document.createElement('canvas');
const size = 16;
patternCanvas.width = size;
patternCanvas.height = size;
const context = patternCanvas.getContext('2d');

context.strokeStyle = colorOpacity(colorNATR, 0.5);
context.lineWidth = 2;
context.beginPath();
context.moveTo(0, size);
context.lineTo(size, 0);
context.stroke();
const diagonalPattern = context.createPattern(patternCanvas, 'repeat');

function polygonStyleFunctionNATR(feature, resolution) {
  const text = feature.get('Name');
  return polygonStyleFunction(feature, resolution, text, colorNATR);
}
function polygonStyleFunctionNATRL(feature, resolution) {
  const text = feature.get('Name');
  return polygonStyleFunction(feature, resolution, text, colorNATR, false, true, diagonalPattern);
}

const colorNT = 'rgba(115, 0, 0, 1)';
function lineStyleFunctionNT(feature, resolution, name = '', overflowCheck = false) {
  let text = '';
  if (name !== '') {
    text = name;
  } else {
    text = feature.get('NAME');
    if (text === undefined) {
      text = feature.get('Name');
    }
  }
  let overflow = true;
  if (overflowCheck) {
    // Allow overflow on long sections to have some labels
    if (feature.getGeometry().getLength() < Math.max(200, 150 * resolution)) {
      overflow = false;
    }
  }
  return lineStyleFunction(feature, resolution, text, colorNT, overflow);
}

function createVectorLayer(stylefunc, url, cache, extentCountry) {
  return new VectorLayer({
    minZoom: 6,
    extent: extentCountry,
    style: stylefunc,
    source: new VectorSource({
      attributions: 'Boundaries:&nbsp;Contains&nbsp;public&nbsp;sector&nbsp;information&nbsp;licensed&nbsp;under&nbsp;the&nbsp;<a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" target="_blank">OGL</a>.',
      projection: projection27700,
      format: GeoJSONObjectID27700,
      loader: cachedFeaturesLoader(cache),
      strategy: (extent) => (intersects(extent, extentCountry) ? cacheGridStrategy(extent) : []),
      url: (extent) => `${url}version=2.0.0&request=GetFeature&outputFormat=application/json&srsname=EPSG:27700&bbox=${extent}`,
    }),
  });
}

function createVectorLayerScotGov(stylefunc, layer, cachePrefix) {
  return new VectorLayer({
    minZoom: 6,
    extent: extentScotland,
    style: stylefunc,
    source: new VectorSource({
      attributions: 'Boundaries:&nbsp;©&nbsp;NatureScot&nbsp;(<a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" target="_blank">OGL</a>).',
      projection: projection27700,
      format: new EsriJSONObjectID(),
      loader: cachedFeaturesLoader(`${cachePrefix}-GB-SCO`),
      strategy: (extent) => (intersects(extent, extentScotland) ? cacheGridStrategy(extent) : []),
      url: (extent) => 'https://maps.gov.scot/server/services/ScotGov/ProtectedSites/MapServer/WFSServer?service=WFS&'
          + `typeName=${layer}&outputFormat=ESRIGEOJSON&version=2.0.0&`
          + `request=GetFeature&srsname=EPSG%3A27700&bbox=${extent}`,
    }),
  });
}

function vectorLayerEngland(stylefunc, url, cachePrefix) {
  return new VectorLayer({
    minZoom: 6,
    extent: extentEngland,
    style: stylefunc,
    source: new VectorSource({
      attributions: 'Boundaries:&nbsp;©&nbsp;Natural&nbsp;England&nbsp;(<a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" target="_blank">OGL</a>).',
      format: new EsriJSONMLS(),
      projection: projection27700,
      loader: cachedFeaturesLoader(`${cachePrefix}-GB-ENG`),
      strategy: (extent) => (intersects(extent, extentEngland) ? cacheGridStrategy(extent) : []),
      url: (extent) => `${url}f=json&returnGeometry=true&spatialRel=esriSpatialRelIntersects&geometry=`
        + `{"xmin":${extent[0]},"xmax":${extent[2]},"ymin":${extent[1]},"ymax":${extent[3]},"spatialReference":{"wkid":27700}}&`
        + 'geometryType=esriGeometryEnvelope&inSR=27700&outFields=*&outSR=27700',
    }),
  });
}

function vectorLayerScotland(stylefunc, url, cachePrefix) {
  const layer = createVectorLayer(stylefunc, url, `${cachePrefix}-GB-SCT`, extentScotland);
  layer.getSource().setAttributions('Boundaries:&nbsp;©&nbsp;NatureScot&nbsp;(<a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" target="_blank">OGL</a>).');
  return layer;
}
function vectorLayerWales(stylefunc, url, cachePrefix) {
  const layer = createVectorLayer(stylefunc, url, `${cachePrefix}-GB-WLS`, extentWales);
  layer.getSource().setAttributions('Boundaries:&nbsp;©&nbsp;Natural&nbsp;Resources&nbsp;Wales&nbsp;(<a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" target="_blank">OGL</a>).');
  return layer;
}
function vectorLayerNorthernIreland(stylefunc, url, cachePrefix) {
  return new VectorLayer({
    minZoom: 6,
    extent: extentNorthernIreland,
    style: stylefunc,
    source: new VectorSource({
      attributions: 'Boundaries:&nbsp;©&nbsp;NIEA&nbsp;(<a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" target="_blank">OGL</a>).',
      format: GeoJSONObjectID27700,
      projection: projection27700,
      loader: cachedFeaturesLoader(`${cachePrefix}-GB-NIR`),
      strategy: (extent) => (
        intersects(extent, extentNorthernIreland) ? cacheGridStrategy(extent) : []),
      url: url,
    }),
  });
}

function createLayerGroup(
  title,
  shortTitle,
  stylefunc,
  urlEngland,
  urlScotland,
  urlWales,
  urlNorthernIreland,
  visible = true,
) {
  const layers = [];
  if (urlEngland) {
    layers.push(vectorLayerEngland(stylefunc, urlEngland, shortTitle));
  }
  if (urlScotland) {
    layers.push(vectorLayerScotland(stylefunc, urlScotland, shortTitle));
  }
  if (urlWales) {
    layers.push(vectorLayerWales(stylefunc, urlWales, shortTitle));
  }
  if (urlNorthernIreland) {
    layers.push(vectorLayerNorthernIreland(stylefunc, urlNorthernIreland, shortTitle));
  }
  return new LayerGroup({
    title: title,
    shortTitle: shortTitle,
    combine: true,
    visible: visible,
    minZoom: 6,
    layers: layers,
  });
}

function countryStrategy(extent) {
  const extents = [];
  [extentGuernsey, extentJersey, extentIsleOfMan, extentNorthernIreland,
    extentWales, extentScotland, extentEngland].forEach(
    (cExtent) => {
      if (intersects(extent, cExtent)) {
        if (cExtent === extentEngland) {
          extents.push(extentWales); // Due to overlap
          extents.push(extentIsleOfMan);
        }
        extents.push(cExtent);
      }
    },
  );
  return extents;
}

function otaGridStrategy(extent) {
  const newExtent = transformExtent(extent, projection27700, 'EPSG:4326');
  const [x0, y0, xN, yN] = [
    Math.floor(newExtent[0]),
    Math.floor(newExtent[1] * 2) / 2,
    Math.ceil(newExtent[2]),
    Math.ceil(newExtent[3] * 2) / 2];
  const extents = [];
  for (let x = x0; x < xN; x += 1) {
    for (let y = y0; y < yN; y += 0.5) {
      extents.push(transformExtent([x, y, x + 1, y + 0.5], 'EPSG:4326', projection27700));
    }
  }
  return extents;
}

function hotaSource(radius = 0) {
  return new VectorSource({
    attributions: 'HOTA&nbsp;references:&nbsp;<a href="https://cqhota.app/" target="_blank">CQHOTA</a>.',
    projection: projection27700,
    strategy: otaGridStrategy,
    loader: function loader(extent, resolution, projection, success, failure) {
      const vectorSource = this;
      const newExtent = transformExtent(extent, projection27700, 'EPSG:4326');
      const [west, south, east, north] = [
        Math.round(newExtent[0]),
        Math.round(newExtent[1] * 2) / 2,
        Math.round(newExtent[2]),
        Math.round(newExtent[3] * 2) / 2,
      ];
      const url = `https://cqhota.app/api/v1/references?bbox=${west},${south},${east},${north}`;
      const xhr = new XMLHttpRequest();
      xhr.open('GET', url);
      xhr.responseType = 'json';
      function onError() {
        vectorSource.removeLoadedExtent(extent);
        failure();
      }
      xhr.onerror = onError;
      xhr.onload = () => {
        if (xhr.status === 200 && Array.isArray(xhr.response)) {
          const features = xhr.response
            .filter((item) => (
              typeof item.code === 'string'
              && Number.isFinite(item.lat)
              && Number.isFinite(item.lon)
              && vectorSource.getFeatureById(item.code) === null
            ))
            .map((item) => {
              const center = fromLonLat([item.lon, item.lat], projection27700);
              let geometry = new Point(center);
              if (radius > 0) {
                const coordinates = [];
                const nSteps = 128;
                for (let i = 0; i <= nSteps; i += 1) {
                  const angle = (2 * Math.PI * (i / nSteps)) % (2 * Math.PI);
                  coordinates.push([
                    center[0] + Math.cos(-angle) * radius,
                    center[1] + Math.sin(-angle) * radius,
                  ]);
                }
                geometry = new Polygon([coordinates]);
              }
              const feature = new Feature({
                geometry,
                reference: item.code,
                name: item.name_en || item.name_ro || item.code,
              });
              feature.setId(item.code);
              return feature;
            });
          vectorSource.addFeatures(features);
          success(features);
        } else {
          onError();
        }
      };
      xhr.send();
    },
  });
}

function gridLoader(source, prefixFunc, extent, projection, success, level) {
  const features = [];
  const newExtent = transformExtent(extent, projection27700, projection);
  let step = 100000;
  for (let n = 1; n < level; n += 1) {
    step /= 10;
  }
  const e0 = Math.floor(newExtent[0] / step) * step;
  const n0 = Math.floor(newExtent[1] / step) * step;
  const eN = Math.ceil(newExtent[2] / step) * step;
  const nN = Math.ceil(newExtent[3] / step) * step;
  for (let e = e0; e < eN + step; e += step) {
    for (let n = n0; n < nN + step; n += step) {
      const prefix = prefixFunc(e, n);
      if (prefix) {
        let grid = `${prefix}`;
        if (level > 1) {
          grid += String(Math.floor((e % 100000) / step)).padStart(level - 1, '0');
          grid += String(Math.floor((n % 100000) / step)).padStart(level - 1, '0');
        }
        const feature = new Feature({
          geometry: new Polygon(
            [[[e, n],
              [e + step, n],
              [e + step, n + step],
              [e, n + step],
              [e, n]]],
          ).transform(projection, projection27700),
        });
        feature.setId(grid);
        features.push(feature);
      }
    }
  }
  source.addFeatures(features);
  success(features);
}

const OSMSource = new OSM({
  attributions: 'Map:&nbsp;©<a href="https://openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>&nbsp;contributors.',
});

class RepeaterVectorSource extends VectorSource {
  constructor(options) {
    super({
      attributions: 'Repeaters:<a href="https://ukrepeater.net/" target="_blank">©&nbsp;ukreapter.net</a>',
      strategy: (extent) => (
        getMaidenheadGridFeatures27700(extent, 2).map(
          (feature) => (feature.getGeometry().getExtent()),
        )
      ),
      loader: function loader(extent, resolution, projection, success, failure) {
        const vectorSource = this;
        const [lon, lat] = getCenter(transformExtent(extent, projection27700, 'EPSG:4326'));
        const grid = getMaidenheadGrid(lon, lat, 2);
        const url = `https://api-beta.rsgb.online/locator/${grid}`;
        const xhr = new XMLHttpRequest();
        xhr.open('GET', url);
        xhr.responseType = 'json';
        function onError() {
          vectorSource.removeLoadedExtent(extent);
          failure();
        }
        xhr.onerror = onError;
        xhr.onload = () => {
          const features = [];
          if (xhr.status === 200) {
            xhr.response.data.filter(
              (item) => (
                vectorSource.band === item.band
                && vectorSource.types.has(item.type)
                && item.modeCodes?.filter((x) => (vectorSource.modes.has(x[0]))).length > 0),
            ).forEach((item) => {
              const ngr = item.extraDetails?.ngr;
              if (ngr) {
                const feature = new Feature({
                  geometry: new Point(osGridToEastingNorthing(ngr)),
                  reference: item.repeater,
                  refUrl: item.id,
                  name: `${item.band} ${item.modeCodes.join('')}`,
                });
                feature.setId(item.id);
                features.push(feature);
              }
            });
            vectorSource.addFeatures(features);
            success(features);
          } else {
            onError();
          }
        };
        xhr.send();
      },
    });
    this.band = options.band;
    this.modes = options.modes;
    this.types = options.types;
  }
}

// Used for layers switching between Circle and Polygon styles
const dataCache = {};
function withData(url, func, error) {
  if (dataCache[url] !== undefined) {
    func(dataCache[url]);
  } else {
    const xhr = new XMLHttpRequest();
    xhr.responseType = 'json';
    xhr.open('GET', url);
    xhr.onerror = error;
    xhr.onload = () => {
      if (xhr.status === 200) {
        dataCache[url] = new GeoJSONReference({
          dataProjection: projection27700,
        }).readFeaturesFromObject(xhr.response);
        func(dataCache[url]);
      } else {
        error();
      }
    };
    xhr.send();
  }
}

const map = new Map({
  target: 'map',
  controls: [new Zoom(), new Rotate(), new ScaleLine()],
  view: new View({
    projection: projection27700,
    center: fromLonLat([-4, 54], projection27700),
    zoom: 2,
    maxZoom: 15,
  }),
  layers: [
    new LayerGroup({
      title: 'Base maps',
      layers: [
        new VectorTileLayer({
          title: 'Ordnance Survey',
          shortTitle: 'OS',
          type: 'base',
          visible: false,
          extent: [-238375, 0, 900000, 1376256],
          declutter: true,
          source: new VectorTileSource({
            attributions: 'Map:&nbsp;Contains&nbsp;OS&nbsp;data&nbsp;©Crown&nbsp;copyright&nbsp;and&nbsp;database&nbsp;rights&nbsp;YYYY.'.replace('YYYY', new Date().getFullYear()),
            projection: projection27700,
            tileGrid: new TileGrid({
              origin: [-238375, 1376256],
              resolutions: [
                3584,
                1792,
                896,
                448,
                224,
                112,
                56,
                28,
                14,
                7,
                3.5,
                1.75,
                0.875,
                0.4375,
                0.21875,
                0.109375,
              ],
              tileSize: 512,
            }),
          }),
        }),
        new ImageLayer({
          title: 'OSM (Greyscale)',
          shortTitle: 'OSMG',
          type: 'base',
          source: new RasterSource({
            sources: [OSMSource],
            operation: (pixels) => {
              const pixel = pixels[0];

              const r = pixel[0];
              const g = pixel[1];
              const b = pixel[2];

              const v = 0.2126 * r + 0.7152 * g + 0.0722 * b;

              pixel[0] = v; // Red
              pixel[1] = v; // Green
              pixel[2] = v; // Blue

              return pixel;
            },
          }),
        }),
        new TileLayer({
          title: 'OSM',
          shortTitle: 'OSM',
          type: 'base',
          visible: false,
          source: OSMSource,
        }),
        new TileLayer({
          title: 'OpenTopoMap',
          shortTitle: 'OTM',
          type: 'base',
          visible: false,
          source: new XYZ({
            attributions: 'Map&nbsp;data:&nbsp;©<a href="https://openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>&nbsp;contributors,&nbsp;SRTM. '
              + 'Map&nbsp;display:&nbsp;©<a href="http://opentopomap.org" target="_blank">OpenTopoMap</a>&nbsp;(<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank">CC-BY-SA</a>).',
            url: 'https://{a-c}.tile.opentopomap.org/{z}/{x}/{y}.png',
          }),
        }),
        new TileLayer({
          title: 'ESRI World Imagery',
          shortTitle: 'ESRIWI',
          type: 'base',
          visible: false,
          source: new XYZ({
            attributions: ['Powered by Esri',
              'Source: Esri, DigitalGlobe, GeoEye, Earthstar Geographics, CNES/Airbus DS, USDA, USGS, AeroGRID, IGN, and the GIS User Community'],
            attributionsCollapsible: false,
            url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            maxZoom: 23
          })
        })
      ],
    }),
    new LayerGroup({
      title: 'Overlays',
      layers: [
        new LayerGroup({
          title: `${legendBox(colorUTLA)} Counties and Unitary Authorities`,
          shortTitle: 'UTLA',
          combine: true,
          visible: false,
          minZoom: 4,
          layers: [
            createCTYUALayer('BSC', 'CTYUA25BSC', {
              minZoom: 4,
              minResolution: ctyuaGeneralisedResolution,
            }),
            createCTYUALayer('BGC', 'CTYUA25BGC', {
              minZoom: 4,
              minResolution: ctyuaDetailResolution,
              maxResolution: ctyuaGeneralisedResolution,
            }),
            createCTYUALayer('BFC', 'CTYUA25BFC', {
              minZoom: 4,
              maxResolution: ctyuaDetailResolution,
            }),
          ],
        }),
        new LayerGroup({
          title: 'CI MGRS Grid (CI WAB Squares)',
          shortTitle: 'CIG',
          visible: false,
          combine: true,
          layers: [[1.5, 5], [5, 20]].map((zoom, level) => new VectorLayer({
            minZoom: zoom[0],
            maxZoom: zoom[1],
            extent: extentChannelIslands,
            style: gridStyle,
            source: new VectorSource({
              overlaps: false,
              strategy: bboxStrategy,
              loader: function loader(extent, resolution, projection, success) {
                return gridLoader(
                  this,
                  MGRSPrefix,
                  extent,
                  'EPSG:32630',
                  success,
                  level + 1,
                );
              },
            }),
          })),
        }),
        new LayerGroup({
          title: 'Irish Grid (NI WAB Squares)',
          shortTitle: 'IRG',
          visible: false,
          combine: true,
          layers: [[1.5, 5], [5, 20]].map((zoom, level) => new VectorLayer({
            minZoom: zoom[0],
            maxZoom: zoom[1],
            extent: extentIreland,
            style: gridStyle,
            source: new VectorSource({
              overlaps: false,
              strategy: bboxStrategy,
              loader: function loader(extent, resolution, projection, success) {
                return gridLoader(
                  this,
                  (e, n) => ((e >= 0) ? IrishPrefix(e, n) : null),
                  extent,
                  'EPSG:29902',
                  success,
                  level + 1,
                );
              },
            }),
          })),
        }),
        new LayerGroup({
          title: 'OS Grid (GB WAB Squares)',
          shortTitle: 'OSG',
          visible: false,
          combine: true,
          layers: [[1.5, 5], [5, 20]].map((zoom, level) => new VectorLayer({
            minZoom: zoom[0],
            maxZoom: zoom[1],
            extent: extend([...extentEngland], extentScotland),
            style: gridStyle,
            source: new VectorSource({
              overlaps: false,
              strategy: bboxStrategy,
              loader: function loader(extent, resolution, projection, success) {
                return gridLoader(
                  this,
                  (e, n) => {
                    try {
                      return OSGBPrefix(e, n);
                    } catch (error) {
                      return null;
                    }
                  },
                  extent,
                  projection,
                  success,
                  level + 1,
                );
              },
            }),
          })),
        }),
        new LayerGroup({
          title: 'Maidenhead Grid',
          shortTitle: 'MHG',
          visible: false,
          combine: true,
          layers: [[0, 2], [2, 6], [6, 20]].map((zoom, level) => new VectorLayer({
            minZoom: zoom[0],
            maxZoom: zoom[1],
            style: (feature) => new Style({
              stroke: new Stroke({
                color: 'rgba(255, 100, 100, 0.2)',
                width: 3,
              }),
              text: new Text({
                text: feature.getId(),
                font: 'bold 25px ui-rounded',
                stroke: new Stroke({color: 'rgba(255, 100, 100, 0.5)', width: 2}),
                fill: null,
              }),
            }),
            source: new VectorSource({
              projection: projection27700,
              overlaps: false,
              strategy: bboxStrategy,
              loader: function loader(extent, resolution, projection, success) {
                const features = getMaidenheadGridFeatures27700(extent, level + 1);
                this.addFeatures(features);
                success(features);
              },
            }),
          })),
        }),
      ],
    }),
    new LayerGroup({
      title: 'Repeaters',
      layers: [
        new VectorLayer({
          title: `${legendTriangle('#31eb85', 90)}${legendTriangle('#31eb85', 180)} 70cm (Digital/Mixed)`,
          shortTitle: 'REP70CMD',
          refUrl: 'https://ukrepeater.net/my_repeater.php?id=',
          minZoom: 6,
          visible: false,
          style: (feature, resolution) => triangleStyleFunction(feature, resolution, '#31eb85'),
          source: new RepeaterVectorSource({band: '70CM', modes: new Set('DMFPN'), types: new Set(['AV', 'DV', 'DM'])}),
        }),
        new VectorLayer({
          title: `${legendTriangle('#31eb85')}${legendTriangle('#31eb85', 180)} 70cm (Analogue/Mixed)`,
          shortTitle: 'REP70CMA',
          refUrl: 'https://ukrepeater.net/my_repeater.php?id=',
          minZoom: 6,
          visible: false,
          style: (feature, resolution) => triangleStyleFunction(feature, resolution, '#31eb85'),
          source: new RepeaterVectorSource({band: '70CM', modes: new Set('A'), types: new Set(['AV', 'DV', 'DM'])}),

        }),
        new VectorLayer({
          title: `${legendTriangle('#edb940', 90)}${legendTriangle('#edb940', 180)} 2m (Digital/Mixed)`,
          shortTitle: 'REP2MD',
          refUrl: 'https://ukrepeater.net/my_repeater.php?id=',
          minZoom: 6,
          visible: false,
          style: (feature, resolution) => triangleStyleFunction(feature, resolution, '#edb940'),
          source: new RepeaterVectorSource({band: '2M', modes: new Set('DMFPN'), types: new Set(['AV', 'DV', 'DM'])}),
        }),
        new VectorLayer({
          title: `${legendTriangle('#edb940')}${legendTriangle('#edb940', 180)} 2m (Analogue/Mixed)`,
          shortTitle: 'REP2MA',
          refUrl: 'https://ukrepeater.net/my_repeater.php?id=',
          minZoom: 6,
          visible: false,
          style: (feature, resolution) => triangleStyleFunction(feature, resolution, '#edb940'),
          source: new RepeaterVectorSource({band: '2M', modes: new Set('A'), types: new Set(['AV', 'DV', 'DM'])}),
        }),
      ],
    }),
    new LayerGroup({
      title: 'Designations',
      layers: [
        createLayerGroup(
          `${legendBox(colorCROW, false)} Open Access Land (CRoW Act)`,
          'CROW',
          polygonStyleFunctionCROW,
          'https://services.arcgis.com/JJzESW51TqeY9uat/ArcGIS/rest/services/CRoW_Act_2000_Access_Layer/FeatureServer/0/query?',
          null,
          'https://datamap.gov.wales/geoserver/wfs?service=wfs&typeName=inspire-nrw:NRW_OPEN_COUNTRY_2014,inspire-nrw:NRW_COMMON_LAND_2014,inspire-nrw:NRW_PUBLIC_FOREST_2014,inspire-nrw:NRW_OTHER_STATUTORY_LAND_2014,inspire-nrw:NRW_OTHER_DEDICATED_LAND&',
          null,
          false,
        ),
        new LayerGroup({
          title: `${legendLine(colorNT)} National Trails / Coast Paths`,
          shortTitle: 'NT',
          combine: true,
          visible: true,
          minZoom: 6,
          layers: [
            vectorLayerEngland(lineStyleFunctionNT, 'https://services.arcgis.com/JJzESW51TqeY9uat/ArcGIS/rest/services/National_Trails_England/FeatureServer/0/query?', 'NT'),
            vectorLayerEngland((f, r) => lineStyleFunctionNT(f, r, 'King Charles III England Coast Path', true), 'https://services.arcgis.com/JJzESW51TqeY9uat/ArcGIS/rest/services/England_Coast_Path_Route/FeatureServer/0/query?', 'NTCP'),
            vectorLayerWales(lineStyleFunctionNT, 'https://datamap.gov.wales/geoserver/wfs?service=wfs&typeName=inspire-nrw:NRW_NATIONAL_TRAIL&', 'NT'),
            vectorLayerWales((f, r) => lineStyleFunctionNT(f, r, 'Wales Coast Path'), 'https://datamap.gov.wales/geoserver/wfs?service=wfs&typeName=inspire-nrw:NRW_WALES_COASTAL_PATH&', 'NTCP'),
            vectorLayerScotland((f, r) => lineStyleFunctionNT(f, r, 'John Muir Way'), 'https://ogc.nature.scot/geoserver/landscape/wfs?service=wfs&typeName=landscape:jmw&', 'NTJMW'),
            new VectorLayer({
              minZoom: 6,
              style: (f, r) => lineStyleFunctionNT(f, r, 'Fife Coast Path'),
              source: new VectorSource({
                projection: projection27700,
                format: GeoJSON27700,
                url: FIFE_COAST_PATH,
              }),
            }),
            new VectorLayer({
              minZoom: 6,
              style: (f, r) => lineStyleFunctionNT(f, r, 'Monarch\'s Way'),
              source: new VectorSource({
                projection: projection27700,
                format: GeoJSON27700,
                url: MONARCHS_WAY,
              }),
            }),
          ],
        }),
        new LayerGroup({
          title: `${legendBox(colorLAKE)} Lakes`,
          shortTitle: 'LAKE',
          combine: true,
          visible: false,
          minZoom: 6,
          layers: [
            new VectorLayer({
              minZoom: 6,
              style: polygonStyleFunctionLAKE,
              source: new VectorSource({
                attributions: 'Boundaries:&nbsp;©&nbsp;UK&nbsp;Centre&nbsp;for&nbsp;Ecology&nbsp;&amp;&nbsp;Hydrology&nbsp;(<a href="https://uklakes.ceh.ac.uk/about.html" target="_blank">Based on OGL</a>).',
                format: GeoJSON27700,
                projection: projection27700,
                loader: cachedFeaturesLoader('LAKE'),
                strategy: cacheGridStrategy,
                url: (extent) => `https://uklakes.ceh.ac.uk/geoserver/UK_LAKES/ows?service=WFS&typeName=UK_LAKES%3Auklakes_poly_v3.6.1&version=2.0.0&request=GetFeature&outputFormat=application/json&srsname=EPSG:27700&bbox=${extent},EPSG:27700&propertyName=NAME,geom`,
              }),
            }),
          ],
        }),
        new LayerGroup({
          title: `${legendBox(colorNATR)} National Trust (Always Open)<br>${legendBox(colorNATR, true, true)} National Trust (Limited Access)`,
          shortTitle: 'NATR',
          combine: true,
          visible: false,
          minZoom: 6,
          layers: [
            new VectorLayer({
              minZoom: 6,
              style: polygonStyleFunctionNATR,
              source: new VectorSource({
                attributions: 'Boundaries:&nbsp;©&nbsp;National&nbsp;Trust&nbsp;(<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank">CC-BY-4.0</a>).',
                format: new EsriJSON(),
                projection: projection27700,
                loader: cachedFeaturesLoader('NATR'),
                strategy: cacheGridStrategy,
                url: (extent) => 'https://services-eu1.arcgis.com/NPIbx47lsIiu2pqz/arcgis/rest/services/National_Trust_Open_Data_Land_Always_Open/FeatureServer/0/query?'
                  + 'f=json&returnGeometry=true&spatialRel=esriSpatialRelIntersects&geometry='
                  + `{"xmin":${extent[0]},"xmax":${extent[2]},"ymin":${extent[1]},"ymax":${extent[3]},"spatialReference":{"wkid":27700}}&`
                  + 'geometryType=esriGeometryEnvelope&inSR=27700&outFields=OBJECTID,Name&outSR=27700',
              }),
            }),
            new VectorLayer({
              minZoom: 6,
              style: polygonStyleFunctionNATRL,
              source: new VectorSource({
                attributions: 'Boundaries:&nbsp;©&nbsp;National&nbsp;Trust&nbsp;(<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank">CC-BY-4.0</a>).',
                format: new EsriJSON(),
                projection: projection27700,
                loader: cachedFeaturesLoader('NATRL'),
                strategy: cacheGridStrategy,
                url: (extent) => 'https://services-eu1.arcgis.com/NPIbx47lsIiu2pqz/arcgis/rest/services/National_Trust_Open_Data_Land_Limited_Access/FeatureServer/0/query?'
                  + 'f=json&returnGeometry=true&spatialRel=esriSpatialRelIntersects&geometry='
                  + `{"xmin":${extent[0]},"xmax":${extent[2]},"ymin":${extent[1]},"ymax":${extent[3]},"spatialReference":{"wkid":27700}}&`
                  + 'geometryType=esriGeometryEnvelope&inSR=27700&outFields=OBJECTID,Name&outSR=27700',
              }),
            }),
          ],
        }),
        createLayerGroup( // Previously Areas of Outstanding Natural Beauty
          `${legendBox(colorAONB)} National Landscapes / AONB`,
          'AONB',
          polygonStyleFunctionAONB,
          'https://services.arcgis.com/JJzESW51TqeY9uat/ArcGIS/rest/services/Areas_of_Outstanding_Natural_Beauty_England/FeatureServer/0/query?',
          null, // National Scenic Areas below
          'https://datamap.gov.wales/geoserver/wfs?service=wfs&typeName=inspire-nrw:NRW_AONB&',
          NI_AONB,
          false,
        ),
        new LayerGroup({
          title: `${legendBox(colorAONB)} National Scenic Areas`,
          shortTitle: 'NSA',
          combine: true,
          visible: false,
          minZoom: 6,
          layers: [
            createVectorLayerScotGov(polygonStyleFunctionNSA, 'PS:NationalScenicAreas', 'NSA'),
          ],
        }),
        new LayerGroup({
          title: `${legendBox(colorFP)} Forest Parks / Recreation Areas`,
          shortTitle: 'FP',
          combine: true,
          visible: false,
          minZoom: 6,
          layers: [
            vectorLayerWales(
              polygonStyleFunctionFP,
              'https://datamap.gov.wales/geoserver/wfs?service=wfs&typeName=inspire-nrw:NRW_GB_RECREATION_AREAS&',
              'FP',
            ),
            new VectorLayer({
              minZoom: 6,
              style: polygonStyleFunctionFP,
              source: new VectorSource({
                attributions: 'Boundaries:&nbsp;©&nbsp;NatureScot&nbsp;(<a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" target="_blank">OGL</a>).',
                projection: projection27700,
                format: GeoJSONObjectID27700,
                loader: cachedFeaturesLoader('FP'),
                strategy: cacheGridStrategy,
                url: (extent) => `https://ogc.nature.scot/geoserver/wfs?service=wfs&typeName=scottishforestry:National_Forest_Estate_Forest_Parks&version=2.0.0&request=GetFeature&outputFormat=application/json&srsname=EPSG:27700&bbox=${extent}`
              })
            }),
            new VectorLayer({
              minZoom: 6,
              style: polygonStyleFunctionFP,
              extent: [412255, 304343, 455122, 328306],
              source: new VectorSource({
                attributions: 'Boundaries:&nbsp;©&nbsp;The&nbsp;National&nbsp;Forest&nbsp;Company.',
                projection: projection27700,
                format: GeoJSON27700,
                url: NATIONAL_FOREST,
              }),
            }),
          ],
        }),
        new LayerGroup({
          title: `${legendBox(colorNP)} National/Regional Parks`,
          shortTitle: 'NP',
          combine: true,
          visible: false,
          minZoom: 6,
          layers: [
            vectorLayerEngland(
              polygonStyleFunctionNP,
              'https://services.arcgis.com/JJzESW51TqeY9uat/ArcGIS/rest/services/National_Parks_England/FeatureServer/0/query?',
              'NP',
            ),
            vectorLayerWales(
              polygonStyleFunctionNP,
              'https://datamap.gov.wales/geoserver/wfs?service=wfs&typeName=inspire-nrw:NRW_NATIONAL_PARK&',
              'NP',
            ),
            createVectorLayerScotGov(polygonStyleFunctionNP, 'PS:CairngormsNationalPark', 'NP'),
            createVectorLayerScotGov(polygonStyleFunctionNP, 'PS:LochLomondTrossachsNationalPark', 'NP'),
            vectorLayerScotland(
              polygonStyleFunctionNP,
              'https://ogc.nature.scot/geoserver/protectedareas/wfs?service=wfs&typeName=protectedareas:rp&',
              'NP',
            ),
          ],
        }),
        createLayerGroup(
          `${legendBox(colorSSSI)} Sites of Special Scientific Interest`,
          'SSSI',
          polygonStyleFunctionSSSI,
          'https://services.arcgis.com/JJzESW51TqeY9uat/ArcGIS/rest/services/SSSI_England/FeatureServer/0/query?',
          'https://ogc.nature.scot/geoserver/protectedareas/wfs?service=wfs&typeName=protectedareas:sssi&',
          'https://datamap.gov.wales/geoserver/wfs?service=wfs&typeName=inspire-nrw:NRW_SSSI&',
          NI_ASSI,
          false,
        ),
        createLayerGroup(
          `${legendBox(colorSAC)} Special Areas of Conservation`,
          'SAC',
          polygonStyleFunctionSAC,
          'https://services.arcgis.com/JJzESW51TqeY9uat/ArcGIS/rest/services/Special_Areas_of_Conservation_England/FeatureServer/0/query?',
          'https://ogc.nature.scot/geoserver/protectedareas/wfs?service=wfs&typeName=protectedareas:sac&',
          'https://datamap.gov.wales/geoserver/wfs?service=wfs&typeName=inspire-nrw:NRW_SAC&',
          NI_SAC,
          false,
        ),
        createLayerGroup(
          `${legendBox(colorSPA)} Special Protection Areas`,
          'SPA',
          polygonStyleFunctionSPA,
          'https://services.arcgis.com/JJzESW51TqeY9uat/ArcGIS/rest/services/Special_Protection_Areas_England/FeatureServer/0/query?',
          'https://ogc.nature.scot/geoserver/protectedareas/wfs?service=wfs&typeName=protectedareas:spa&',
          'https://datamap.gov.wales/geoserver/wfs?service=wfs&typeName=inspire-nrw:NRW_SPA&',
          NI_SPA,
          false,
        ),
        createLayerGroup(
          `${legendBox(colorCPK)} Country Parks`,
          'CPK',
          polygonStyleFunctionCPK,
          'https://services.arcgis.com/JJzESW51TqeY9uat/ArcGIS/rest/services/Country_Parks_England/FeatureServer/0/query?',
          'https://ogc.nature.scot/geoserver/protectedareas/wfs?service=wfs&typeName=protectedareas:cpk&',
          'https://datamap.gov.wales/geoserver/wfs?service=wfs&typeName=geonode:country_parks&',
          null,
        ),
        createLayerGroup(
          `${legendBox(colorLNR)} Local Nature Reserves`,
          'LNR',
          polygonStyleFunctionLNR,
          'https://services.arcgis.com/JJzESW51TqeY9uat/ArcGIS/rest/services/Local_Nature_Reserves_England/FeatureServer/0/query?',
          'https://ogc.nature.scot/geoserver/protectedareas/wfs?service=wfs&typeName=protectedareas:lnr&',
          'https://datamap.gov.wales/geoserver/wfs?service=wfs&typeName=inspire-nrw:NRW_LNR&',
          null,
          false,
        ),
        createLayerGroup(
          `${legendBox(colorNNR)} National Nature Reserves`,
          'NNR',
          polygonStyleFunctionNNR,
          'https://services.arcgis.com/JJzESW51TqeY9uat/arcgis/rest/services/National_Nature_Reserves_England/FeatureServer/0/query?',
          'https://ogc.nature.scot/geoserver/protectedareas/wfs?service=wfs&typeName=protectedareas:nnr&',
          'https://datamap.gov.wales/geoserver/wfs?service=wfs&typeName=inspire-nrw:NRW_NNR&',
          NI_NNR,
        ),
        new LayerGroup({
          title: `${legendBox(colorRSPB)} RSPB Reserves`,
          shortTitle: 'RSPB',
          combine: true,
          minZoom: 6,
          layers: [
            new VectorLayer({
              minZoom: 6,
              style: polygonStyleFunctionRSPB,
              source: new VectorSource({
                attributions: 'Boundaries:&nbsp;RSPB&nbsp;Geographic&nbsp;Data&nbsp;End&nbsp;User&nbsp;Agreement.',
                format: new EsriJSON(),
                projection: projection27700,
                strategy: cacheGridStrategy,
                loader: cachedFeaturesLoader('RSPB'),
                url: (extent) => 'https://services1.arcgis.com/h1C9f6qsGKmqXsVs/ArcGIS/rest/services/RSPB_Public_Reserves/FeatureServer/0/query/?'
                  + 'f=json&returnGeometry=true&spatialRel=esriSpatialRelIntersects&geometry='
                  + `{"xmin":${extent[0]},"xmax":${extent[2]},"ymin":${extent[1]},"ymax":${extent[3]},"spatialReference":{"wkid":27700}}&`
                  + 'geometryType=esriGeometryEnvelope&inSR=27700&outFields=OBJECTID,Name&outSR=27700&where=Access%3D\'Publicised\'',
              }),
            }),
          ],
        }),
      ],
    }),
    new LayerGroup({
      title: 'Programmes',
      layers: [
        new LayerGroup({
          title: `${legendDot('rgba(255, 100, 82, 0.5)')} Trigpoints`,
          shortTitle: 'TRIG',
          combine: true,
          visible: false,
          minZoom: 6,
          layers: [
            new VectorLayer({
              refUrl: 'https://trigpointing.uk/trig/',
              updateWhileInteracting: true,
              updateWhileAnimating: true,
              style: (feature, resolution) => pointStyleFunction(feature, resolution, 'rgba(255, 100, 82, 1)', 250 / resolution),
              source: new VectorSource({
                attributions: 'Trigpoints:&nbsp;<a href="https://trigpointing.uk/" target="_blank">TrigpointingUK</a>.',
                projection: projection27700,
                format: GeoJSON27700,
                url: TRIGPOINTS,
              }),
            }),
            new VectorLayer({
              updateWhileInteracting: true,
              updateWhileAnimating: true,
              style: (feature, resolution) => pointStyleFunction(feature, resolution, 'rgba(255, 100, 82, 1)', 250 / resolution),
              source: new VectorSource({
                attributions: 'Trigpoints NI:&nbsp;compiled by Ross McDonald.',
                projection: projection27700,
                format: GeoJSON27700,
                url: OSNI_TRIGPOINTS,
              }),
            }),
          ],
        }),
        new VectorLayer({
          title: `${legendDot('rgba(186, 82, 255, 1)')} Islands on the Air`,
          shortTitle: 'IOTA',
          refUrl: 'https://www.iota-world.org/iotamaps/index_tools.php?what=getgrpislands&grp=',
          minZoom: 6,
          visible: false,
          style: (feature, resolution) => pointStyleFunction(feature, resolution, 'rgba(186, 82, 255, 1)'),
          source: new VectorSource({
            attributions: 'IOTA&nbsp;references:&nbsp;<a href="https://www.iota-world.org/" target="_blank">Islands&nbsp;on&nbsp;the&nbsp;Air</a>.',
            format: GeoJSON27700,
            url: IOTA,
          }),
        }),
        new LayerGroup({
          title: `${legendDot('rgba(216, 27, 96, 0.5)')} History On The Air`,
          shortTitle: 'HOTA',
          minZoom: 6,
          combine: true,
          layers: [
            new VectorLayer({
              refUrl: 'https://cqhota.app/references/',
              maxZoom: 11,
              updateWhileInteracting: true,
              updateWhileAnimating: true,
              style: (feature, resolution) => pointStyleFunction(
                feature,
                resolution,
                'rgba(216, 27, 96, 1)',
                500 / resolution,
              ),
              source: hotaSource(),
            }),
            new VectorLayer({
              refUrl: 'https://cqhota.app/references/',
              minZoom: 11,
              updateWhileInteracting: true,
              updateWhileAnimating: true,
              style: (feature, resolution) => polygonStyleFunction(
                feature,
                resolution,
                `${feature.get('reference')} ${feature.get('name')}`,
                'rgba(216, 27, 96, 1)',
                true,
              ),
              source: hotaSource(500),
            }),
          ],
        }),
        new LayerGroup({
          title: `${legendDot('rgba(234, 255, 0, 0.5)')} Protected Area Radio Community`,
          shortTitle: 'PARC',
          combine: true,
          visible: false,
          minZoom: 6,
          layers: [
            new VectorLayer({
              refUrl: 'https://parc-community.com/parks/',
              style: (feature, resolution) => pointStyleFunction(feature, resolution, 'rgba(234, 255, 0, 1)'),
              source: new VectorSource({
                attributions: 'PARC&nbsp;references:&nbsp;<a href="https://parc-community.com/" target="_blank">PARC</a>.',
                projection: projection27700,
                format: GeoJSON27700,
                url: PARC,
              }),
            }),
          ],
        }),
        new VectorLayer({
          title: `${legendDot('rgba(15, 110, 120, 1)')} Coastlines on the Air`,
          shortTitle: 'COTA',
          refUrl: 'https://ukcota.com/coastlines/',
          minZoom: 6,
          visible: false,
          style: (feature, resolution) => pointStyleFunction(feature, resolution, 'rgba(15, 110, 120, 1)'),
          source: new VectorSource({
            attributions: 'COTA&nbsp;references:<a href="https://ukcota.com/" target="_blank">©&nbsp;Coastlines&nbsp;on&nbsp;the&nbsp;Air</a>',
            strategy: bboxStrategy,
            loader: function loader(extent, resolution, projection, success, failure) {
              const vectorSource = this;
              const xhr = new XMLHttpRequest();
              xhr.open('GET', 'https://ukcota.com/references.json');
              xhr.responseType = 'json';
              function onError() {
                vectorSource.removeLoadedExtent(extent);
                failure();
              }
              xhr.onerror = onError;
              xhr.onload = () => {
                if (xhr.status === 200 && Array.isArray(xhr.response.references)) {
                  const features = xhr.response.references.map((item) => {
                    const feature = new Feature({
                      geometry: new Point(fromLonLat([item.longitude, item.latitude], projection27700)),
                      reference: item.reference,
                      name: item.name,
                    });
                    feature.setId(item.reference);
                    return feature;
                  });
                  vectorSource.addFeatures(features);
                  success(features);
                } else {
                  onError();
                }
              };
              xhr.send();
            },
          }),
        }),
        new LayerGroup({
          title: `${legendDot('rgba(42, 42, 42, 0.5)')} Towers on the Air`,
          shortTitle: 'TOTA',
          combine: true,
          visible: false,
          minZoom: 6,
          layers: [
            new VectorLayer({
              refUrl: 'https://wwtota.com/seznam/karta_rozhledny.php?lang=en&ref=',
              maxZoom: 11,
              updateWhileInteracting: true,
              updateWhileAnimating: true,
              style: (feature, resolution) => pointStyleFunction(feature, resolution, 'rgba(42, 42, 42, 1)', 200 / resolution),
              source: new VectorSource({
                attributions: 'TOTA&nbsp;references:<a href="https://wwtota.com/" target="_blank">©&nbsp;TOTA</a>.',
                loader: function loader(extent, resolution, projection, success, failure) {
                  const vectorSource = this;
                  withData(
                    TOTA,
                    (features) => {
                      vectorSource.addFeatures(features);
                      success(features);
                    },
                    () => {
                      vectorSource.removeLoadedExtent(extent);
                      failure();
                    },
                  );
                },
              }),
            }),
            new VectorLayer({
              refUrl: 'https://wwtota.com/seznam/karta_rozhledny.php?lang=en&ref=',
              minZoom: 11,
              updateWhileInteracting: true,
              updateWhileAnimating: true,
              style: (feature, resolution) => polygonStyleFunction(feature, resolution, `${feature.get('reference')} ${feature.get('name')}`, 'rgba(42, 42, 42, 1)', true),
              source: new VectorSource({
                attributions: 'TOTA&nbsp;references:<a href="https://wwtota.com/" target="_blank">©&nbsp;TOTA</a>.',
                strategy: bboxStrategy,
                loader: function loader(extent, resolution, projection, success, failure) {
                  const vectorSource = this;
                  withData(
                    TOTA,
                    (features) => {
                      const newFeatures = [];
                      const expandedExtent = buffer(extent, 200); // To capture centre point
                      features.forEach((feature) => {
                        const geometry = feature.getGeometry();
                        if (vectorSource.getFeatureById(feature.getId()) === null
                            && geometry.intersectsExtent(expandedExtent)) {
                          const coordinates = [];
                          const nSteps = 128;
                          const centerXY = geometry.getCoordinates();
                          for (let i = 0; i < nSteps + 1; i += 1) {
                            const angle = (2 * Math.PI * (i / nSteps)) % (2 * Math.PI);
                            const x = centerXY[0] + Math.cos(-angle) * 200;
                            const y = centerXY[1] + Math.sin(-angle) * 200;
                            coordinates.push([x, y]);
                          }
                          const newFeature = feature.clone();
                          newFeature.setGeometry(new Polygon([coordinates]));
                          newFeature.setId(feature.getId()); // ID reset on clone
                          newFeatures.push(newFeature);
                        }
                      });
                      vectorSource.addFeatures(newFeatures);
                      success(newFeatures);
                    },
                    () => {
                      vectorSource.removeLoadedExtent(extent);
                      failure();
                    },
                  );
                },
              }),
            }),
          ],
        }),
        new LayerGroup({
          title: `${legendDot('rgba(255, 132, 0, 0.5)')} Lakes and Lagoons on the Air`,
          shortTitle: 'LLOTA',
          combine: true,
          visible: false,
          minZoom: 6,
          layers: [
            new VectorLayer({
              refUrl: 'https://llota.app/list/ref/',
              style: (feature, resolution) => pointStyleFunction(feature, resolution, 'rgba(225, 132, 0, 1)'),
              source: new VectorSource({
                attributions: 'LLOTA&nbsp;references:&nbsp;<a href="https://llota.app/" target="_blank">LLOTA</a>.',
                projection: projection27700,
                format: GeoJSON27700,
                url: LLOTA,
              }),
            }),
          ],
        }),
        new LayerGroup({
          title: `${legendDot('rgba(249, 157, 68, 0.5)')} Mills on the Air`,
          shortTitle: 'MOTA',
          combine: true,
          visible: false,
          minZoom: 6,
          layers: [
            new VectorLayer({
              refUrl: 'https://www.cqgma.org/zinfo.php?ref=',
              maxZoom: 11,
              updateWhileInteracting: true,
              updateWhileAnimating: true,
              style: (feature, resolution) => pointStyleFunction(feature, resolution, 'rgba(249, 157, 68, 1)', 1000 / resolution),
              source: new VectorSource({
                attributions: 'MOTA&nbsp;references:<a href="https://www.cqgma.org/mota/" target="_blank">©&nbsp;GMA&nbsp;MOTA</a>.',
                loader: function loader(extent, resolution, projection, success, failure) {
                  const vectorSource = this;
                  withData(
                    MOTA,
                    (features) => {
                      vectorSource.addFeatures(features);
                      success(features);
                    },
                    () => {
                      vectorSource.removeLoadedExtent(extent);
                      failure();
                    },
                  );
                },
              }),
            }),
            new VectorLayer({
              refUrl: 'https://www.cqgma.org/zinfo.php?ref=',
              minZoom: 11,
              updateWhileInteracting: true,
              updateWhileAnimating: true,
              style: (feature, resolution) => polygonStyleFunction(feature, resolution, `${feature.get('reference')} ${feature.get('name')}`, 'rgba(249, 157, 68, 1)', true),
              source: new VectorSource({
                attributions: 'MOTA&nbsp;references:<a href="https://www.cqgma.org/mota/" target="_blank">©&nbsp;GMA&nbsp;MOTA</a>.',
                strategy: bboxStrategy,
                loader: function loader(extent, resolution, projection, success, failure) {
                  const vectorSource = this;
                  withData(
                    MOTA,
                    (features) => {
                      const newFeatures = [];
                      const expandedExtent = buffer(extent, 1000); // To capture centre point
                      features.forEach((feature) => {
                        const geometry = feature.getGeometry();
                        if (vectorSource.getFeatureById(feature.getId()) === null
                            && geometry.intersectsExtent(expandedExtent)) {
                          const coordinates = [];
                          const nSteps = 128;
                          const centerXY = geometry.getCoordinates();
                          for (let i = 0; i < nSteps + 1; i += 1) {
                            const angle = (2 * Math.PI * (i / nSteps)) % (2 * Math.PI);
                            const x = centerXY[0] + Math.cos(-angle) * 1000;
                            const y = centerXY[1] + Math.sin(-angle) * 1000;
                            coordinates.push([x, y]);
                          }
                          const newFeature = feature.clone();
                          newFeature.setGeometry(new Polygon([coordinates]));
                          newFeature.setId(feature.getId()); // ID reset on clone
                          newFeatures.push(newFeature);
                        }
                      });
                      vectorSource.addFeatures(newFeatures);
                      success(newFeatures);
                    },
                    () => {
                      vectorSource.removeLoadedExtent(extent);
                      failure();
                    },
                  );
                },
              }),
            }),
          ],
        }),
        new LayerGroup({
          title: `${legendDot('rgba(50, 180, 150, 0.5)')} World Castles Award`,
          shortTitle: 'WCA',
          combine: true,
          visible: false,
          minZoom: 6,
          layers: [
            new VectorLayer({
              maxZoom: 11,
              updateWhileInteracting: true,
              updateWhileAnimating: true,
              style: (feature, resolution) => pointStyleFunction(feature, resolution, 'rgba(50, 180, 150, 1)', 1000 / resolution),
              source: new VectorSource({
                attributions: 'WCA&nbsp;references:<a href="http://wcagroup.org" target="_blank">©&nbsp;World&nbsp;Castles&nbsp;Award</a>.',
                loader: function loader(extent, resolution, projection, success, failure) {
                  const vectorSource = this;
                  withData(
                    WCA,
                    (features) => {
                      vectorSource.addFeatures(features);
                      success(features);
                    },
                    () => {
                      vectorSource.removeLoadedExtent(extent);
                      failure();
                    },
                  );
                },
              }),
            }),
            new VectorLayer({
              minZoom: 11,
              updateWhileInteracting: true,
              updateWhileAnimating: true,
              style: (feature, resolution) => polygonStyleFunction(feature, resolution, `${feature.get('reference')} ${feature.get('name')}`, 'rgba(50, 180, 150, 1)', true),
              source: new VectorSource({
                attributions: 'WCA&nbsp;references:<a href="http://wcagroup.org" target="_blank">©&nbsp;World&nbsp;Castles&nbsp;Award</a>.',
                strategy: bboxStrategy,
                loader: function loader(extent, resolution, projection, success, failure) {
                  const vectorSource = this;
                  withData(
                    WCA,
                    (features) => {
                      const newFeatures = [];
                      const expandedExtent = buffer(extent, 1000); // To capture centre point
                      features.forEach((feature) => {
                        const geometry = feature.getGeometry();
                        if (vectorSource.getFeatureById(feature.getId()) === null
                            && geometry.intersectsExtent(expandedExtent)) {
                          const coordinates = [];
                          const nSteps = 128;
                          const centerXY = geometry.getCoordinates();
                          for (let i = 0; i < nSteps + 1; i += 1) {
                            const angle = (2 * Math.PI * (i / nSteps)) % (2 * Math.PI);
                            const x = centerXY[0] + Math.cos(-angle) * 1000;
                            const y = centerXY[1] + Math.sin(-angle) * 1000;
                            coordinates.push([x, y]);
                          }
                          const newFeature = feature.clone();
                          newFeature.setGeometry(new Polygon([coordinates]));
                          newFeature.setId(feature.getId()); // ID reset on clone
                          newFeatures.push(newFeature);
                        }
                      });
                      vectorSource.addFeatures(newFeatures);
                      success(newFeatures);
                    },
                    () => {
                      vectorSource.removeLoadedExtent(extent);
                      failure();
                    },
                  );
                },
              }),
            }),
          ],
        }),
        new LayerGroup({
          title: `${legendDot('rgba(122, 174, 0, 0.5)')} UK Bunkers on the Air`,
          shortTitle: 'BOTA',
          combine: true,
          visible: false,
          minZoom: 6,
          layers: [
            new VectorLayer({
              refUrl: 'https://ukbota.net/atlas/?bunker=',
              maxZoom: 11,
              updateWhileInteracting: true,
              updateWhileAnimating: true,
              style: (feature, resolution) => pointStyleFunction(feature, resolution, 'rgba(122, 174, 0, 1)', 1000 / resolution),
              source: new VectorSource({
                attributions: 'UKBOTA&nbsp;references:<a href="https://bunkersontheair.org/" target="_blank">©&nbsp;Bunkers&nbsp;on&nbsp;the&nbsp;Air</a>.',
                format: new GeoJSONReference({featureProjection: projection27700}),
                strategy: otaGridStrategy,
                url: (extent) => {
                  const newExtent = transformExtent(extent, projection27700, 'EPSG:4326');
                  const [minLon, minLat, maxLon, maxLat] = [
                    Math.round(newExtent[0]),
                    Math.round(newExtent[1] * 2) / 2,
                    Math.round(newExtent[2]),
                    Math.round(newExtent[3] * 2) / 2];
                  return `https://api.wwbota.org/bunkers/?format=GEOJSON&bbox=${minLon},${minLat},${maxLon},${maxLat}`;
                },
              }),
            }),
            new VectorLayer({
              refUrl: 'https://ukbota.net/atlas/?bunker=',
              minZoom: 11,
              updateWhileInteracting: true,
              updateWhileAnimating: true,
              style: (feature, resolution) => polygonStyleFunction(feature, resolution, `${feature.get('reference')} ${feature.get('name')}`, 'rgba(122, 174, 0, 1)', true),
              source: new VectorSource({
                attributions: 'UKBOTA&nbsp;references:<a href="https://bunkersontheair.org/" target="_blank">©&nbsp;Bunkers&nbsp;on&nbsp;the&nbsp;Air</a>.',
                format: new GeoJSONReference({featureProjection: projection27700}),
                strategy: otaGridStrategy,
                loader: function loader(extent, resolution, projection, success, failure) {
                  const vectorSource = this;
                  const newExtent = transformExtent(extent, projection27700, 'EPSG:4326');
                  const [minLon, minLat, maxLon, maxLat] = [
                    Math.round(newExtent[0]),
                    Math.round(newExtent[1] * 2) / 2,
                    Math.round(newExtent[2]),
                    Math.round(newExtent[3] * 2) / 2];
                  const url = `https://api.wwbota.org/bunkers/?format=GEOJSON&bbox=${minLon},${minLat},${maxLon},${maxLat}`;
                  const xhr = new XMLHttpRequest();
                  xhr.open('GET', url);
                  xhr.responseType = 'json';
                  function onError() {
                    vectorSource.removeLoadedExtent(extent);
                    failure();
                  }
                  xhr.onerror = onError;
                  xhr.onload = () => {
                    if (xhr.status === 200) {
                      const newFeatures = [];
                      const features = vectorSource.getFormat().readFeatures(xhr.response);
                      features.forEach((feature) => {
                        const geometry = feature.getGeometry();
                        if (vectorSource.getFeatureById(feature.getId()) === null) {
                          const coordinates = [];
                          const nSteps = 128;
                          const centerXY = geometry.getCoordinates();
                          for (let i = 0; i < nSteps + 1; i += 1) {
                            const angle = (2 * Math.PI * (i / nSteps)) % (2 * Math.PI);
                            const x = centerXY[0] + Math.cos(-angle) * 1000;
                            const y = centerXY[1] + Math.sin(-angle) * 1000;
                            coordinates.push([x, y]);
                          }
                          feature.setGeometry(new Polygon([coordinates]));
                          newFeatures.push(feature);
                        }
                      });
                      vectorSource.addFeatures(newFeatures);
                      success(newFeatures);
                    };
                  };
                  xhr.send();
                },
              }),
            }),
          ],
        }),
        new VectorLayer({
          title: `${legendDot('rgb(59, 240, 186)')} Wainwrights on the Air`,
          shortTitle: 'WAIN',
          refUrl: 'https://www.wota.org.uk/mm_',
          minZoom: 6,
          visible: false,
          style: (feature, resolution) => pointStyleFunction(feature, resolution, 'rgba(59, 240, 186, 1)'),
          extent: extentEngland,
          source: new VectorSource({
            attributions: 'WOTA&nbsp;references:<a href="https://www.wota.org.uk/" target="_blank">©&nbsp;WOTA</a>',
            format: new GeoJSONWOTA(),
            url: WOTA,
          }),
        }),
        new VectorLayer({
          title: `${legendDot('rgba(218, 70, 255, 1)')} HuMPs Excl. Marilyns Award`,
          shortTitle: 'HEMA',
          refUrl: 'http://hema.org.uk/fullSummit.jsp?summitKey=',
          minZoom: 6,
          visible: false,
          style: (feature, resolution) => pointStyleFunction(feature, resolution, 'rgba(218, 70, 255, 1)'),
          source: new VectorSource({
            attributions: 'HEMA&nbsp;references:<a href="http://hema.org.uk/" target="_blank">©&nbsp;HEMA</a>',
            format: GeoJSON27700,
            url: HEMA,
          }),
        }),
        new VectorLayer({
          title: `${legendDot('rgba(122, 174, 255, 1)')} Summits on the Air`,
          shortTitle: 'SOTA',
          refUrl: 'https://www.sotadata.org.uk/en/summit/',
          minZoom: 6,
          visible: false,
          style: (feature, resolution) => pointStyleFunction(feature, resolution, 'rgba(122, 174, 255, 1)'),
          source: new VectorSource({
            attributions: 'SOTA&nbsp;references:<a href="https://www.sota.org.uk/" target="_blank">©&nbsp;Summits&nbsp;on&nbsp;the&nbsp;Air</a>',
            format: GeoJSON27700,
            strategy: countryStrategy,
            loader: function loader(extent, resolution, projection, success, failure) {
              const vectorSource = this;
              const code = extentToCode(extent);
              if (!code) {
                failure(); // shouldn't ever get here
                return;
              }
              const url = `https://api-db2.sota.org.uk/api/associations/${code}`;
              const xhr = new XMLHttpRequest();
              xhr.open('GET', url);
              xhr.responseType = 'json';
              function onError() {
                vectorSource.removeLoadedExtent(extent);
                failure();
              }
              xhr.onerror = onError;
              xhr.onload = () => {
                if (xhr.status === 200) {
                  xhr.response.regions.forEach((region) => {
                    const features = [];
                    const rUrl = `https://api-db2.sota.org.uk/api/regions/${region.associationCode}/${region.regionCode}`;
                    const rXhr = new XMLHttpRequest();
                    rXhr.open('GET', rUrl);
                    rXhr.responseType = 'json';
                    rXhr.onerror = onError;
                    rXhr.onload = () => {
                      if (xhr.status === 200) {
                        rXhr.response.summits.forEach((summit) => {
                          const feature = new Feature({
                            geometry: new Point(
                              fromLonLat(
                                [summit.longitude, summit.latitude],
                                projection27700,
                              ),
                            ),
                            reference: summit.summitCode,
                            name: summit.name,
                          });
                          feature.setId(summit.summitCode);
                          features.push(feature);
                        });
                        vectorSource.addFeatures(features);
                      }
                    };
                    rXhr.send();
                  });
                } else {
                  onError();
                }
              };
              xhr.send();
            },
          }),
        }),
        new VectorLayer({
          title: `${legendDot('#00FF00')} World Wide Flora & Fauna`,
          shortTitle: 'WWFF',
          refUrl: 'https://wwff.co/directory/?showRef=',
          minZoom: 6,
          style: (feature, resolution) => pointStyleFunction(feature, resolution, '#00FF00'),
          visible: false,
          source: new VectorSource({
            attributions: 'WWFF&nbsp;references:&nbsp;<a href="https://wwff.co/" target="_blank">WWFF</a>;&nbsp;<a href="https://wwff.co/" target="_blank">GxFF</a>;&nbsp;<a href="https://www.cqgma.org/" target="_blank">GMA</a>.',
            projection: projection27700,
            format: GeoJSON27700,
            url: WWFF,
          }),
        }),
        new VectorLayer({
          title: `${legendDot('#FFFF00')} Parks on the Air`,
          shortTitle: 'POTA',
          refUrl: 'https://pota.app/#/park/',
          minZoom: 6,
          style: (feature, resolution) => pointStyleFunction(feature, resolution, '#FFFF00'),
          source: new VectorSource({
            attributions: 'POTA&nbsp;references:&nbsp;<a href="https://parksontheair.com/" target="_blank">Parks&nbsp;on&nbsp;the&nbsp;Air®.</a>',
            projection: projection27700,
            format: new GeoJSONReference({featureProjection: projection27700}),
            strategy: otaGridStrategy,
            url: (extent) => {
              const newExtent = transformExtent(extent, projection27700, 'EPSG:4326');
              const [minLon, minLat, maxLon, maxLat] = [
                Math.round(newExtent[0]),
                Math.round(newExtent[1] * 2) / 2,
                Math.round(newExtent[2]),
                Math.round(newExtent[3] * 2) / 2];
              return `https://api.pota.app/park/grids/${minLat}/${minLon}/${maxLat}/${maxLon}/0`;
            },
          }),
        }),
      ],
    }),
  ],
});

const osLayer = map.getLayers().getArray()[0].getLayers().getArray()[0];
applyStyle(
  osLayer,
  'https://raw.githubusercontent.com/OrdnanceSurvey/OS-Vector-Tile-API-Stylesheets/refs/heads/main/OS_VTS_27700_Light.json',
  {
    resolutions: [
      3584,
      1792,
      896,
      448,
      224,
      112,
      56,
      28,
      14,
      7,
      3.5,
      1.75,
      0.875,
      0.4375,
      0.21875,
      0.109375,
    ],
    transformRequest(url, type) {
      if (type !== 'Style' && url.startsWith('https://api.os.uk')) {
        url = new URL(url);
        if (!url.searchParams.has('key')) url.searchParams.append('key', import.meta.env.VITE_OS_APIKEY);
        if (!url.searchParams.has('srs')) url.searchParams.append('srs', 27700);
        return new Request(url);
      }
      return undefined;
    },
  },
);

function osAPIBranding() {
  const brandingElem = document.getElementById('os-api-branding');
  const scaleElem = document.getElementsByClassName('ol-scale-line')[0];
  if (osLayer.getVisible()) {
    osLayer.setDeclutter(true);
    if (brandingElem) {
      brandingElem.style.display = 'block';
      scaleElem.style.display = 'none';
    }
  } else {
    osLayer.setDeclutter(false);
    if (brandingElem) {
      brandingElem.style.display = 'none';
      scaleElem.style.display = 'block';
    }
  }
}
map.once('rendercomplete', () => {
  osAPIBranding();
  osLayer.on('change:visible', osAPIBranding);
});

const link = new Link({params: ['x', 'y', 'z'], replace: true});
function layersLinkCallback(newValue) {
  const layers = newValue?.split(' ') || mapOptions.activeLayers.getArray();
  if (layers?.length) { // only update if no null
    LayerSwitcher.forEachRecursive(map, (layer) => {
      const shortTitle = layer.get('shortTitle');
      if (shortTitle) {
        if (layers.includes(shortTitle)
            || (layers.includes('REP2M') && shortTitle.startsWith('REP2M'))
            || (layers.includes('REP70CM') && shortTitle.startsWith('REP70CM'))
            || (layers.includes('BING') && shortTitle === "ESRIWI")) {
          layer.setVisible(true);
        } else {
          layer.setVisible(false);
        }
      }
    });
  }
}
layersLinkCallback(link.track('layers', layersLinkCallback));
let initialLocate = !link.track('x', () => {});
const initialZoom = parseFloat(link.track('z', () => {}));
map.once('movestart', () => { // initial centre map call
  // Don't move map if user already interacted with it
  map.on('movestart', () => { initialLocate = false; });
});

LayerSwitcher.forEachRecursive(map, (layer) => {
  const shortTitle = layer.get('shortTitle');
  if (shortTitle) {
    if (layer.getVisible() && !mapOptions.activeLayers.getArray().includes(shortTitle)) {
      mapOptions.activeLayers.push(shortTitle);
    }
    layer.on('change:visible', () => {
      if (layer.getVisible()) {
        mapOptions.activeLayers.push(shortTitle);
      } else {
        mapOptions.activeLayers.remove(shortTitle);
      }
    });
  }
});
mapOptions.activeLayers.on('change:length', () => {
  const layerString = [...new Set(mapOptions.activeLayers.getArray())].join(' ');
  link.update('layers', layerString);
  localStorage.setItem('activeLayers', layerString);
});
if (mapOptions.activeLayers.getArray().length) {
  link.update('layers', mapOptions.activeLayers.getArray().join(' '));
}
map.addInteraction(link);

// Close attribution on map move; open when layers change.
const supportLink = document.getElementById('support-link');
if (!supportLink) {
  throw new Error('Buy Me a Coffee link element is missing');
}
map.addControl(new Control({element: supportLink}));

const attribution = new Attribution({collapsible: true, collapsed: false});
map.addControl(attribution);
map.once('movestart', () => { // initial centre map call
  map.on('movestart', () => { attribution.setCollapsed(true); });
});
LayerSwitcher.forEachRecursive(map, (layer) => {
  layer.on('change:visible', () => {
    if (layer.getVisible()) { attribution.setCollapsed(false); }
  });
});

const popup = new Popup();
map.addOverlay(popup);
map.on('singleclick', (event) => {
  const refs = new Set();
  const content = document.createElement('ul');
  map.forEachFeatureAtPixel(
    event.pixel,
    (feature, layer) => {
      const popupField = layer.get('popupField');
      if (popupField) {
        const name = feature.get(popupField);
        if (name) {
          const listItem = document.createElement('li');
          listItem.textContent = name;
          content.appendChild(listItem);
        }
        return;
      }

      const ref = feature.get('reference');
      if (!refs.has(ref)) {
        refs.add(ref);

        let url = layer.get('refUrl');
        if (feature.get('refUrl')) {
          url += feature.get('refUrl');
        } else {
          url += ref;
        }
        const refLink = document.createElement('a');
        refLink.href = url;
        refLink.textContent = `${ref} ${feature.get('name')}`;
        refLink.target = '_blank';

        const listItem = document.createElement('li');
        listItem.appendChild(refLink);
        content.appendChild(listItem);
      }
    },
    {
      layerFilter: (layer) => layer.get('refUrl') || layer.get('popupField'),
      hitTolerance: 2,
    },
  );
  const mapsLink = document.createElement('a');
  const [lon, lat] = toLonLat(event.coordinate, projection27700)
  mapsLink.href = `https://www.google.com/maps/search/?api=1&query=${lat}%2C${lon}`;
  mapsLink.textContent = `Google Maps`;
  mapsLink.target = '_blank';
  const listItem = document.createElement('li');
  listItem.appendChild(mapsLink);
  content.appendChild(listItem);
  if (content.hasChildNodes()) { popup.show(event.coordinate, content); }
});

const zoomInLayer = new VectorLayer({
  style: new Style({
    text: new Text({
      text: 'Zoom In',
      font: '30px ui-rounded',
      fill: new Fill({color: '#000000'}),
      stroke: new Stroke({color: '#000000', width: 1}),
    }),
  }),
  source: new VectorSource({
    attributions: '<a href="https://github.com/kwirk/pota-gb-map" target="_blank">Developed&nbsp;by&nbsp;Steven&nbsp;Hiscocks&nbsp;M1SDH.</a>',
    projection: projection27700,
    format: GeoJSON27700,
    strategy: bboxStrategy,
    loader: function loader(extent, resolution, projection, success) {
      this.clear();
      if (resolution >= 85) { // zoom > 6
        this.addFeature(
          new Feature({
            geometry: new Point([
              (extent[0] + extent[2]) / 2, (extent[1] + extent[3]) / 2,
            ]),
          }),
        );
      }
      success();
    },
  }),
});
map.addLayer(zoomInLayer);
map.on('movestart', () => {
  zoomInLayer.getSource().refresh();
});

const source = new VectorSource();
const layer = new VectorLayer({
  source: source,
  style: (feature, resolution) => {
    if (feature.getGeometry().getType() === 'Point') {
      return new Style({
        text: createTextStyle(feature, resolution, feature.get('text'), '#AAAAFF', 2),
        image: new CircleStyle({
          radius: 5,
          fill: new Fill({color: '#AAAAFF'}),
          stroke: new Stroke({color: '#0000FF', width: 1}),
        }),
      });
    }
    return polygonStyleFunction(feature, resolution, null, '#AAAAFF50');
  },
});
map.addLayer(layer);

function locateFunc(zoom = 12) {
  if (!source.isEmpty()) {
    map.getView().fit(source.getExtent(), {
      maxZoom: zoom,
      duration: 500,
    });
  }
}

navigator.geolocation.watchPosition(
  (pos) => {
    const coords = [pos.coords.longitude, pos.coords.latitude];
    const accuracy = circular(coords, pos.coords.accuracy);
    const [e, n] = fromLonLat(coords, projection27700);
    source.clear(true);
    if (containsCoordinate(projection27700.getExtent(), [e, n])) {
      const features = [new Feature({
        geometry: new Point([e, n]),
        text: `${getMaidenheadGrid(...coords, 3)}\n${locationToWABSquare(e, n)}`,
      })];
      if (pos.coords.accuracy <= 1000) {
        features.push(new Feature(accuracy.transform('EPSG:4326', projection27700)));
      }
      source.addFeatures(features);
      if (initialLocate) {
        initialLocate = false;
        locateFunc(initialZoom || 6.01);
      }
    }
  },
  () => {},
  {
    enableHighAccuracy: true,
  },
);

const locate = document.createElement('div');
locate.className = 'ol-control ol-unselectable locate';
locate.innerHTML = '<button title="Locate me">◎</button>';
locate.addEventListener('click', () => locateFunc());
map.addControl(
  new Control({
    element: locate,
  }),
);

const textIncrease = document.createElement('div');
textIncrease.className = 'ol-control ol-unselectable text-increase';
textIncrease.innerHTML = '<button title="Text Size Increase"><div style="font-size: x-large">A</div></button>';
textIncrease.addEventListener('click', () => {
  mapOptions.textSize ||= 1.0;
  mapOptions.textSize += 0.1;
  localStorage.setItem('textSize', mapOptions.textSize.toFixed(1));
  map.redrawText();
});
map.addControl(
  new Control({
    element: textIncrease,
  }),
);

const textDecrease = document.createElement('div');
textDecrease.className = 'ol-control ol-unselectable text-decrease';
textDecrease.innerHTML = '<button title="Text Size Decrease"><div style="font-size: x-small">A</div></button>';
textDecrease.addEventListener('click', () => {
  mapOptions.textSize ||= 1.0;
  mapOptions.textSize -= 0.1;
  mapOptions.textSize = Math.max(mapOptions.textSize, 0.1);
  localStorage.setItem('textSize', mapOptions.textSize.toFixed(1));
  map.redrawText();
});
map.addControl(
  new Control({
    element: textDecrease,
  }),
);

const layerSwitcher = new LayerSwitcher({
  reverse: true,
  groupSelectStyle: 'none',
  startActive: true,
});
map.addControl(layerSwitcher);
