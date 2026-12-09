//npm install express --save
const express = require("express");
//npm install mysql2 --save
const mysql = require("mysql2");
//npm install cors --save
const cors = require("cors");

const app = express();

const port = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

//Host, user, password database
const connection = mysql.createConnection({
    //process.env.KEYWORD
    host: process.env.DBHOST,
    user: process.env.DBUSER,
    password: process.env.DBPASSWORD,
    database: process.env.DBDATABASE
});

app.listen(port, () =>{
    console.log(`Application is now running on port ${port}`);
});


//Henter alle aktuelle steder med koordinater til kortet
app.get("/steder", (req, res) => {
    const sql = `
        SELECT d.id, d.\`Navn\`, d.\`By\`, d.\`BMO_Score\`, d.\`KIT_Score\`, d.\`Oste_type\`,
               d.\`Pris_BMO\`, d.\`Link\`, k.lat, k.lng
        FROM bmo_data d
                 LEFT JOIN bmo_koordinater k ON k.sted_id = d.id
        WHERE d.\`IsNewest\` = 1
    `;

    connection.query(sql, (err, results) => {
        if (err) {
            console.error(err);
            res.status(500).json({ fejl: "Kunne ikke hente steder" });
            return;
        }
        res.json(results);
    });
});