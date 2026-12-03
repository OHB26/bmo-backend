//npm install express --save
const express = require("express");
//npm install mysql2 --save
const mysql = require("mysql2");
//npm install cors --save
const cors = require("cors");

const app = express();

const port = 3000;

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

app.get("/test", (req, res) => {
    connection.query("SELECT COUNT(*) AS antal FROM bmo_data", (error, rows) => {
        if (error) {
            console.error("MySQL-fejl:", error.code, error.message);
            return res.status(500).json({ message: "Kunne ikke læse databasen" });
        }

        res.json({ antal: rows[0].antal });
    });
});