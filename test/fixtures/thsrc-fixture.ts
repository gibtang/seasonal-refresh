// Real THSR TimeTable/Search response (TaiPei→TaiZhong, 2026/12/18), trimmed to
// the fields the detector fingerprints. Captured 2026-12-15 from the live API.
import type { ThsrcSearchData } from "../../worker/pure";

export const thsrcFixtureRaw = {
  success: true,
  data: {
    DepartureTable: {
      TrainItem: [
        {
                "TrainNumber": "0803",
                "DepartureDate": null,
                "DepartureTime": "06:26",
                "DestinationTime": "07:30",
                "DestinationDate": null,
                "Duration": "01:04",
                "NonReservedCar": "10-12",
                "IsNonReservedDesignated": false,
                "Discount": [
                        {
                                "Id": "9973b559-8279-4bf4-90be-601f7973a39f",
                                "Name": "指定區間團體",
                                "Value": "65折",
                                "Color": "#9e652e",
                                "Discount": "65"
                        }
                ],
                "Note": "",
                "Sequence": 0,
                "StationInfo": [
                        {
                                "StationNo": "01",
                                "StationName": "南港",
                                "DepartureTime": "06:15",
                                "Show": true,
                                "ColorClass": "orange"
                        },
                        {
                                "StationNo": "02",
                                "StationName": "台北",
                                "DepartureTime": "06:26",
                                "Show": true,
                                "ColorClass": "purple"
                        },
                        {
                                "StationNo": "03",
                                "StationName": "板橋",
                                "DepartureTime": "06:34",
                                "Show": true,
                                "ColorClass": "dark_green"
                        },
                        {
                                "StationNo": "04",
                                "StationName": "桃園",
                                "DepartureTime": "06:49",
                                "Show": true,
                                "ColorClass": "light_green"
                        },
                        {
                                "StationNo": "05",
                                "StationName": "新竹",
                                "DepartureTime": "07:02",
                                "Show": true,
                                "ColorClass": "gray"
                        },
                        {
                                "StationNo": "06",
                                "StationName": "苗栗",
                                "DepartureTime": "07:13",
                                "Show": true,
                                "ColorClass": "sky_blue"
                        },
                        {
                                "StationNo": "07",
                                "StationName": "台中",
                                "DepartureTime": "07:32",
                                "Show": true,
                                "ColorClass": "pink"
                        },
                        {
                                "StationNo": "08",
                                "StationName": "彰化",
                                "DepartureTime": "07:45",
                                "Show": true,
                                "ColorClass": "red"
                        },
                        {
                                "StationNo": "09",
                                "StationName": "雲林",
                                "DepartureTime": "07:56",
                                "Show": true,
                                "ColorClass": "dark_blue"
                        },
                        {
                                "StationNo": "10",
                                "StationName": "嘉義",
                                "DepartureTime": "08:10",
                                "Show": true,
                                "ColorClass": "yellow"
                        },
                        {
                                "StationNo": "11",
                                "StationName": "台南",
                                "DepartureTime": "08:28",
                                "Show": true,
                                "ColorClass": "brown"
                        },
                        {
                                "StationNo": "12",
                                "StationName": "左營",
                                "DepartureTime": "08:40",
                                "Show": true,
                                "ColorClass": "blue"
                        }
                ],
                "IsCrossNight": false,
                "RunDate": "2026/12/18",
                "DepartureTime_Order": "06:26",
                "DestinationTime_Order": "07:30",
                "DiscountWord": null
        },
        {
                "TrainNumber": "0203",
                "DepartureDate": null,
                "DepartureTime": "06:30",
                "DestinationTime": "07:18",
                "DestinationDate": null,
                "Duration": "00:48",
                "NonReservedCar": "10-12",
                "IsNonReservedDesignated": false,
                "Discount": [],
                "Note": "",
                "Sequence": 1,
                "StationInfo": [
                        {
                                "StationNo": "01",
                                "StationName": "南港",
                                "DepartureTime": "",
                                "Show": false,
                                "ColorClass": "orange"
                        },
                        {
                                "StationNo": "02",
                                "StationName": "台北",
                                "DepartureTime": "06:30",
                                "Show": true,
                                "ColorClass": "purple"
                        },
                        {
                                "StationNo": "03",
                                "StationName": "板橋",
                                "DepartureTime": "06:38",
                                "Show": true,
                                "ColorClass": "dark_green"
                        },
                        {
                                "StationNo": "04",
                                "StationName": "桃園",
                                "DepartureTime": "",
                                "Show": false,
                                "ColorClass": "light_green"
                        },
                        {
                                "StationNo": "05",
                                "StationName": "新竹",
                                "DepartureTime": "",
                                "Show": false,
                                "ColorClass": "gray"
                        },
                        {
                                "StationNo": "06",
                                "StationName": "苗栗",
                                "DepartureTime": "",
                                "Show": false,
                                "ColorClass": "sky_blue"
                        },
                        {
                                "StationNo": "07",
                                "StationName": "台中",
                                "DepartureTime": "07:20",
                                "Show": true,
                                "ColorClass": "pink"
                        },
                        {
                                "StationNo": "08",
                                "StationName": "彰化",
                                "DepartureTime": "",
                                "Show": false,
                                "ColorClass": "red"
                        },
                        {
                                "StationNo": "09",
                                "StationName": "雲林",
                                "DepartureTime": "",
                                "Show": false,
                                "ColorClass": "dark_blue"
                        },
                        {
                                "StationNo": "10",
                                "StationName": "嘉義",
                                "DepartureTime": "07:45",
                                "Show": true,
                                "ColorClass": "yellow"
                        },
                        {
                                "StationNo": "11",
                                "StationName": "台南",
                                "DepartureTime": "08:03",
                                "Show": true,
                                "ColorClass": "brown"
                        },
                        {
                                "StationNo": "12",
                                "StationName": "左營",
                                "DepartureTime": "08:15",
                                "Show": true,
                                "ColorClass": "blue"
                        }
                ],
                "IsCrossNight": false,
                "RunDate": "2026/12/18",
                "DepartureTime_Order": "06:30",
                "DestinationTime_Order": "07:18",
                "DiscountWord": null
        },
        {
                "TrainNumber": "0603",
                "DepartureDate": null,
                "DepartureTime": "06:51",
                "DestinationTime": "07:51",
                "DestinationDate": null,
                "Duration": "01:00",
                "NonReservedCar": "9-12",
                "IsNonReservedDesignated": false,
                "Discount": [],
                "Note": "",
                "Sequence": 2,
                "StationInfo": [
                        {
                                "StationNo": "01",
                                "StationName": "南港",
                                "DepartureTime": "06:40",
                                "Show": true,
                                "ColorClass": "orange"
                        },
                        {
                                "StationNo": "02",
                                "StationName": "台北",
                                "DepartureTime": "06:51",
                                "Show": true,
                                "ColorClass": "purple"
                        },
                        {
                                "StationNo": "03",
                                "StationName": "板橋",
                                "DepartureTime": "07:00",
                                "Show": true,
                                "ColorClass": "dark_green"
                        },
                        {
                                "StationNo": "04",
                                "StationName": "桃園",
                                "DepartureTime": "07:15",
                                "Show": true,
                                "ColorClass": "light_green"
                        },
                        {
                                "StationNo": "05",
                                "StationName": "新竹",
                                "DepartureTime": "07:27",
                                "Show": true,
                                "ColorClass": "gray"
                        },
                        {
                                "StationNo": "06",
                                "StationName": "苗栗",
                                "DepartureTime": "",
                                "Show": false,
                                "ColorClass": "sky_blue"
                        },
                        {
                                "StationNo": "07",
                                "StationName": "台中",
                                "DepartureTime": "07:53",
                                "Show": true,
                                "ColorClass": "pink"
                        },
                        {
                                "StationNo": "08",
                                "StationName": "彰化",
                                "DepartureTime": "",
                                "Show": false,
                                "ColorClass": "red"
                        },
                        {
                                "StationNo": "09",
                                "StationName": "雲林",
                                "DepartureTime": "",
                                "Show": false,
                                "ColorClass": "dark_blue"
                        },
                        {
                                "StationNo": "10",
                                "StationName": "嘉義",
                                "DepartureTime": "08:19",
                                "Show": true,
                                "ColorClass": "yellow"
                        },
                        {
                                "StationNo": "11",
                                "StationName": "台南",
                                "DepartureTime": "08:38",
                                "Show": true,
                                "ColorClass": "brown"
                        },
                        {
                                "StationNo": "12",
                                "StationName": "左營",
                                "DepartureTime": "08:50",
                                "Show": true,
                                "ColorClass": "blue"
                        }
                ],
                "IsCrossNight": false,
                "RunDate": "2026/12/18",
                "DepartureTime_Order": "06:51",
                "DestinationTime_Order": "07:51",
                "DiscountWord": null
        }
],
      Title: {"StartStationName": "台北", "EndStationName": "台中", "TitleSplit1": "2026/12/18(五) 08:00", "TitleSplit2": "2026/12/18(五)"},
    },
    PriceTable: {
        "Coach": [
                "$700",
                "$350"
        ],
        "Business": [
                "$1250",
                "$625"
        ],
        "Unreserved": [
                "$675",
                "$335"
        ],
        "Column": []
},
  },
};

// Typed view: extractors consume only TrainNumber/times + PriceTable; the raw object
// keeps the API's full field set so fixture drift is visible in diffs.
export const thsrcFixture: ThsrcSearchData = thsrcFixtureRaw;
